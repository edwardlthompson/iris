import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  openText,
  pairOver,
  pairReply,
  proofFor,
  secureSocket,
  sealText,
  sealWithNonce,
  sessionKeyFor,
} from "../www/secure-channel.js";

const vectors = JSON.parse(
  readFileSync(new URL("../../../packages/relay-core/test/vectors.json", import.meta.url), "utf8"),
) as {
  cases: Array<{
    name: string;
    token: string;
    nonceHex: string;
    proofHex: string;
    sessionKeyHex: string;
    sealNonceHex: string;
    plaintext: string;
    sealedHex: string;
  }>;
};

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s: string): Uint8Array =>
  Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

describe("phone secure channel matches the shared vectors", () => {
  for (const c of vectors.cases) {
    it(`reproduces ${c.name} exactly`, () => {
      expect(proofFor(c.token, c.nonceHex)).toBe(c.proofHex);
      const key = sessionKeyFor(c.token, c.nonceHex);
      expect(hex(key)).toBe(c.sessionKeyHex);
      const sealed = sealWithNonce(
        key,
        unhex(c.sealNonceHex),
        new TextEncoder().encode(c.plaintext),
      );
      expect(hex(sealed)).toBe(c.sealedHex);
      expect(openText(key, unhex(c.sealedHex))).toBe(c.plaintext);
    });
  }
});

describe("phone secure channel", () => {
  const key = sessionKeyFor("0123456789abcdef0123456789abcdef", "00112233445566778899aabbccddeeff");

  it("round-trips a message, with a fresh nonce each time", () => {
    const a = sealText(key, '{"type":"status"}');
    const b = sealText(key, '{"type":"status"}');
    expect(openText(key, a)).toBe('{"type":"status"}');
    expect(hex(a)).not.toBe(hex(b));
  });

  it("refuses a frame changed on the way, or opened with another key", () => {
    const sealed = sealText(key, "hello");
    const changed = new Uint8Array(sealed);
    changed[changed.length - 1] ^= 0x01;
    expect(() => openText(key, changed)).toThrow();
    expect(() => openText(new Uint8Array(32).fill(9), sealed)).toThrow();
    expect(() => openText(key, sealed.subarray(0, 10))).toThrow();
  });

  it("answers a challenge with a proof when it holds a token, and with the code when it does not", () => {
    const nonce = "ffeeddccbbaa99887766554433221100";
    expect(
      pairReply({ type: "challenge", nonce }, { token: "0123456789abcdef0123456789abcdef" }),
    ).toEqual({
      type: "pair",
      proof: proofFor("0123456789abcdef0123456789abcdef", nonce),
    });
    expect(pairReply({ type: "challenge", nonce }, { code: "123456" })).toEqual({
      type: "pair",
      code: "123456",
    });
  });

  it("seals what it sends after the session starts, and drops plain text that arrives after it", () => {
    const raw = new FakeSocket();
    const got: string[] = [];
    const wrapped = secureSocket(raw, key);
    wrapped.addEventListener("message", (ev) => got.push(ev.data));
    wrapped.send('{"type":"prompt"}');
    expect(raw.sent[0]).toBeInstanceOf(Uint8Array);
    expect(openText(key, raw.sent[0])).toBe('{"type":"prompt"}');
    raw.emit("message", { data: sealText(key, '{"type":"status"}').buffer });
    raw.emit("message", { data: '{"type":"plain"}' });
    expect(got).toEqual(['{"type":"status"}']);
  });
});

describe("pairing handshake on a socket", () => {
  const token = "0123456789abcdef0123456789abcdef";
  const nonce = "ffeeddccbbaa99887766554433221100";
  const challenge = { data: JSON.stringify({ type: "challenge", nonce }) };
  const sealedFrame = (key: Uint8Array, msg: object) => ({
    data: sealText(key, JSON.stringify(msg)).buffer,
  });

  it("answers the challenge with a proof, and takes the sealed paired reply as the session", async () => {
    const raw = new FakeSocket();
    const pending = pairOver(raw, { token }, 1000);
    raw.emit("message", challenge);
    expect(JSON.parse(raw.texts[0]!)).toEqual({ type: "pair", proof: proofFor(token, nonce) });
    raw.emit(
      "message",
      sealedFrame(sessionKeyFor(token, nonce), { type: "paired", sessionId: "s1" }),
    );
    const result = await pending;
    expect(result?.msg).toMatchObject({ type: "paired", sessionId: "s1" });
    result!.socket.send('{"type":"prefs"}');
    expect(openText(sessionKeyFor(token, nonce), raw.sent.at(-1)!)).toBe('{"type":"prefs"}');
    expect(raw.closed).toBe(false);
  });

  it("pairs by code, and starts the session from the token in the plain paired reply", async () => {
    const raw = new FakeSocket();
    const pending = pairOver(raw, { code: "123456" }, 1000);
    raw.emit("message", challenge);
    expect(JSON.parse(raw.texts[0]!)).toEqual({ type: "pair", code: "123456" });
    const issued = "fedcba9876543210fedcba9876543210";
    raw.emit("message", { data: JSON.stringify({ type: "paired", token: issued }) });
    const result = await pending;
    expect(result?.msg.token).toBe(issued);
    result!.socket.send('{"type":"status"}');
    expect(openText(sessionKeyFor(issued, nonce), raw.sent.at(-1)!)).toBe('{"type":"status"}');
  });

  it("refuses a plain paired reply to a proof, because the host seals that one", async () => {
    const raw = new FakeSocket();
    const pending = pairOver(raw, { token }, 1000);
    raw.emit("message", challenge);
    raw.emit("message", { data: JSON.stringify({ type: "paired", token: "x" }) });
    await expect(pending).resolves.toBeNull();
    expect(raw.closed).toBe(true);
  });

  it("gives up on a refusal from the host", async () => {
    const raw = new FakeSocket();
    const pending = pairOver(raw, { token }, 1000);
    raw.emit("message", challenge);
    raw.emit("message", { data: JSON.stringify({ type: "error", reason: "proof_mismatch" }) });
    await expect(pending).resolves.toBeNull();
    expect(raw.closed).toBe(true);
  });

  it("gives up on a sealed frame that does not open, and on a challenge with a malformed nonce", async () => {
    const raw = new FakeSocket();
    const pending = pairOver(raw, { token }, 1000);
    raw.emit("message", challenge);
    raw.emit("message", { data: new Uint8Array(64).fill(7).buffer });
    await expect(pending).resolves.toBeNull();

    const other = new FakeSocket();
    const badNonce = pairOver(other, { token }, 1000);
    other.emit("message", { data: JSON.stringify({ type: "challenge", nonce: "not-hex" }) });
    await expect(badNonce).resolves.toBeNull();
  });

  it("gives up when the host says nothing in time, or the socket closes first", async () => {
    const slow = new FakeSocket();
    await expect(pairOver(slow, { token }, 20)).resolves.toBeNull();
    expect(slow.closed).toBe(true);

    const dropped = new FakeSocket();
    const pending = pairOver(dropped, { token }, 1000);
    dropped.emit("close", {});
    await expect(pending).resolves.toBeNull();
  });
});

/** A socket that records what it is sent, and lets a test deliver messages to it. */
class FakeSocket {
  readyState = 1;
  closed = false;
  readonly sent: Uint8Array[] = [];
  readonly texts: string[] = [];
  readonly #listeners = new Map<string, Set<(ev: { data: unknown }) => void>>();
  send(data: Uint8Array | string): void {
    if (typeof data === "string") this.texts.push(data);
    else this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  addEventListener(type: string, fn: (ev: { data: unknown }) => void): void {
    if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
    this.#listeners.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: (ev: { data: unknown }) => void): void {
    this.#listeners.get(type)?.delete(fn);
  }
  emit(type: string, ev: { data: unknown }): void {
    for (const fn of this.#listeners.get(type) ?? []) fn(ev);
  }
}
