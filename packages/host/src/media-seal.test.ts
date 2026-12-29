import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MEDIA_ALG, type SealedMedia, mediaKeyId, openMedia, sealMedia } from "./media-seal.js";

type Recipient = { privateKey: Buffer; publicKey: Buffer };

/** A fresh X25519 recipient, as the phone makes one: the raw 32-byte private and public keys. */
function recipient(): Recipient {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  const priv = privateKey.export({ format: "jwk" }) as { d: string };
  const pub = publicKey.export({ format: "jwk" }) as { x: string };
  return {
    privateKey: Buffer.from(priv.d, "base64url"),
    publicKey: Buffer.from(pub.x, "base64url"),
  };
}

const forRecipient = (r: Recipient) => ({
  kid: mediaKeyId(r.publicKey),
  publicKey: r.publicKey.toString("base64"),
});

const header = { id: "img-1", prompt: "a fox in the snow", contentMode: "unrestricted" };
const bytes = Uint8Array.from([137, 80, 78, 71, 0, 255, 16, 32]);

describe("media seal (X25519 to each device, ChaCha20-Poly1305 body)", () => {
  it("opens with the recipient's private key and gives back the header and the bytes", () => {
    const phone = recipient();
    const env = sealMedia({
      id: "img-1",
      header,
      bytes,
      recipients: [forRecipient(phone)],
    });
    const out = openMedia(env, phone);
    expect(out.header).toEqual(header);
    expect(Buffer.from(out.bytes)).toEqual(Buffer.from(bytes));
  });

  it("keeps the prompt and the picture out of the sealed envelope in clear", () => {
    const phone = recipient();
    const env = sealMedia({ id: "img-1", header, bytes, recipients: [forRecipient(phone)] });
    const text = JSON.stringify(env);
    expect(text).not.toContain("a fox in the snow");
    expect(text).not.toContain(Buffer.from(bytes).toString("base64"));
    expect(text).not.toContain(Buffer.from(bytes).toString("hex"));
  });

  it("gives every paired device its own wrap, so each one opens its copy and a stranger cannot", () => {
    const phone = recipient();
    const desktop = recipient();
    const stranger = recipient();
    const env = sealMedia({
      id: "img-1",
      header,
      bytes,
      recipients: [forRecipient(phone), forRecipient(desktop)],
    });
    expect(env.recipients).toHaveLength(2);
    expect(openMedia(env, phone).header).toEqual(header);
    expect(openMedia(env, desktop).header).toEqual(header);
    expect(() => openMedia(env, stranger)).toThrow();
  });

  it("refuses a flipped body byte and a changed id, because both are authenticated", () => {
    const phone = recipient();
    const env = sealMedia({ id: "img-1", header, bytes, recipients: [forRecipient(phone)] });
    const ct = Buffer.from(env.ct, "base64");
    ct[0] = (ct[0] ?? 0) ^ 1;
    expect(() => openMedia({ ...env, ct: ct.toString("base64") }, phone)).toThrow();
    expect(() => openMedia({ ...env, id: "img-2" }, phone)).toThrow();
  });

  it("names the recipient by the first 16 hex digits of the SHA-256 of its public key", () => {
    const phone = recipient();
    const expected = createHash("sha256").update(phone.publicKey).digest("hex").slice(0, 16);
    expect(mediaKeyId(phone.publicKey)).toBe(expected);
    const env = sealMedia({ id: "img-1", header, bytes, recipients: [forRecipient(phone)] });
    expect(env.recipients[0]?.kid).toBe(expected);
    expect(env.alg).toBe(MEDIA_ALG);
    expect(env.v).toBe(1);
  });

  it("refuses to seal when no device has a key, so a picture is never kept in clear", () => {
    expect(() => sealMedia({ id: "img-1", header, bytes, recipients: [] })).toThrow(/recipient/);
  });

  it("uses a fresh content key and nonce every time, so two seals of one picture differ", () => {
    const phone = recipient();
    const a = sealMedia({ id: "img-1", header, bytes, recipients: [forRecipient(phone)] });
    const b = sealMedia({ id: "img-1", header, bytes, recipients: [forRecipient(phone)] });
    expect(a.ct).not.toBe(b.ct);
    expect(a.nonce).not.toBe(b.nonce);
  });

  it("opens the vector the phone also opens (shared fixture for both sides)", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const fixture = JSON.parse(
      readFileSync(path.join(here, "fixtures", "media-seal-v1.json"), "utf8"),
    ) as {
      recipient: { privateKey: string; publicKey: string; kid: string };
      envelope: SealedMedia;
      header: unknown;
      bytes: string;
    };
    const phone = {
      privateKey: Buffer.from(fixture.recipient.privateKey, "base64"),
      publicKey: Buffer.from(fixture.recipient.publicKey, "base64"),
    };
    expect(mediaKeyId(phone.publicKey)).toBe(fixture.recipient.kid);
    const out = openMedia(fixture.envelope, phone);
    expect(out.header).toEqual(fixture.header);
    expect(Buffer.from(out.bytes).toString("base64")).toBe(fixture.bytes);
  });

  it("is not affected by random bytes from the caller: the seal reads its own randomness", () => {
    const phone = recipient();
    const env = sealMedia({
      id: "img-1",
      header,
      bytes: randomBytes(64),
      recipients: [forRecipient(phone)],
    });
    expect(openMedia(env, phone).bytes.length).toBe(64);
  });
});
