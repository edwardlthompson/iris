import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { x25519 } from "../www/vendor/noble-curves-1.9.7/esm/ed25519.js";
import {
  base64ToBytes,
  bytesToBase64,
  loadMediaKey,
  mediaKeyId,
  mediaKeyPublicB64,
  openMediaEnvelope,
} from "../www/media-seal.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(
    path.join(here, "..", "..", "..", "packages", "host", "src", "fixtures", "media-seal-v1.json"),
    "utf8",
  ),
) as {
  recipient: { privateKey: string; publicKey: string; kid: string };
  envelope: Parameters<typeof openMediaEnvelope>[0];
  header: unknown;
  bytes: string;
};

const hex = (s: string) => Uint8Array.from(Buffer.from(s, "hex"));

/** A storage stand-in with the two methods the key store uses. */
function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    size: () => m.size,
  };
}

describe("X25519 (vendored noble-curves 1.9.7) matches RFC 7748 section 6.1", () => {
  it("derives the public keys and the shared secret of the RFC's two parties", () => {
    const alicePriv = hex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
    const bobPriv = hex("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb");
    const alicePub = hex("8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a");
    const bobPub = hex("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f");
    const shared = hex("4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742");
    expect(Buffer.from(x25519.getPublicKey(alicePriv))).toEqual(Buffer.from(alicePub));
    expect(Buffer.from(x25519.getPublicKey(bobPriv))).toEqual(Buffer.from(bobPub));
    expect(Buffer.from(x25519.getSharedSecret(alicePriv, bobPub))).toEqual(Buffer.from(shared));
    expect(Buffer.from(x25519.getSharedSecret(bobPriv, alicePub))).toEqual(Buffer.from(shared));
  });
});

describe("phone media key", () => {
  it("creates one key pair, keeps it, and gives the same public key again", () => {
    const storage = memoryStorage();
    const first = loadMediaKey(storage);
    const second = loadMediaKey(storage);
    expect(first.privateKey.length).toBe(32);
    expect(first.publicKey.length).toBe(32);
    expect(bytesToBase64(second.publicKey)).toBe(bytesToBase64(first.publicKey));
    expect(storage.size()).toBe(1);
  });

  it("publishes the public key as standard base64 and names it by the same key id as the host", () => {
    const key = loadMediaKey(memoryStorage());
    expect(base64ToBytes(mediaKeyPublicB64(key))).toEqual(key.publicKey);
    expect(mediaKeyId(key.publicKey)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("opening a sealed picture (shared vector from the host)", () => {
  it("gives back the same header and bytes the host sealed", () => {
    const key = {
      privateKey: base64ToBytes(fixture.recipient.privateKey),
      publicKey: base64ToBytes(fixture.recipient.publicKey),
    };
    expect(mediaKeyId(key.publicKey)).toBe(fixture.recipient.kid);
    const out = openMediaEnvelope(fixture.envelope, key);
    expect(out.header).toEqual(fixture.header);
    expect(bytesToBase64(out.bytes)).toBe(fixture.bytes);
  });

  it("refuses an envelope for another device", () => {
    const other = loadMediaKey(memoryStorage());
    expect(() => openMediaEnvelope(fixture.envelope, other)).toThrow();
  });

  it("refuses an envelope whose body was changed", () => {
    const key = {
      privateKey: base64ToBytes(fixture.recipient.privateKey),
      publicKey: base64ToBytes(fixture.recipient.publicKey),
    };
    const ct = base64ToBytes(fixture.envelope.ct);
    ct[0] ^= 1;
    expect(() => openMediaEnvelope({ ...fixture.envelope, ct: bytesToBase64(ct) }, key)).toThrow();
  });
});
