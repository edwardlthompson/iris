import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
} from "node:crypto";

/**
 * Sealed media: every picture and reference the host keeps is sealed to each paired device's X25519 public key. The body is
 * encrypted once with a random content key (ChaCha20-Poly1305); that key is wrapped separately for each device with an
 * ephemeral X25519 exchange. The host never holds a private key that opens a picture, so once a picture is sealed only a
 * paired device can read it. The phone opens it with the matching code in apps/phone/www/media-seal.js; both sides read
 * the same vector (fixtures/media-seal-v1.json).
 */
export const MEDIA_ALG = "x25519-hkdf-sha256/chacha20poly1305" as const;
const WRAP_INFO = "iris-media-wrap-v1";
const BODY_AAD = "iris-media-v1";
const TAG_BYTES = 16;

/** A device that may open the pictures: its key id and its raw 32-byte X25519 public key, in standard base64. */
export type MediaRecipient = { kid: string; publicKey: string };
export type MediaWrap = { kid: string; epk: string; wn: string; wk: string };
export type SealedMedia = {
  v: 1;
  alg: typeof MEDIA_ALG;
  id: string;
  recipients: MediaWrap[];
  nonce: string;
  ct: string;
};

// DER prefixes that wrap a raw X25519 key (RFC 8410): SubjectPublicKeyInfo and PKCS#8.
const SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");
const PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");

/** The first 16 hex digits of the SHA-256 of a device's public key: the name a sealed picture gives that device. */
export function mediaKeyId(publicKey: Uint8Array): string {
  return createHash("sha256").update(publicKey).digest("hex").slice(0, 16);
}

function publicKeyObject(raw: Uint8Array) {
  return createPublicKey({
    key: Buffer.concat([SPKI_PREFIX, Buffer.from(raw)]),
    format: "der",
    type: "spki",
  });
}

function privateKeyObject(raw: Uint8Array) {
  return createPrivateKey({
    key: Buffer.concat([PKCS8_PREFIX, Buffer.from(raw)]),
    format: "der",
    type: "pkcs8",
  });
}

function wrapKeyFor(shared: Buffer, epk: Uint8Array, recipientPub: Uint8Array): Buffer {
  return Buffer.from(hkdfSync("sha256", shared, Buffer.concat([epk, recipientPub]), WRAP_INFO, 32));
}

/** ChaCha20-Poly1305: the output is the ciphertext with its 16-byte tag at the end. */
function aeadSeal(key: Buffer, nonce: Buffer, plain: Buffer, aad: Buffer): Buffer {
  const cipher = createCipheriv("chacha20-poly1305", key, nonce);
  cipher.setAAD(aad, { plaintextLength: plain.length });
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([body, cipher.getAuthTag()]);
}

function aeadOpen(key: Buffer, nonce: Buffer, sealed: Buffer, aad: Buffer): Buffer {
  if (sealed.length < TAG_BYTES) throw new Error("sealed media is too short");
  const decipher = createDecipheriv("chacha20-poly1305", key, nonce);
  decipher.setAAD(aad, { plaintextLength: sealed.length - TAG_BYTES });
  decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
  return Buffer.concat([
    decipher.update(sealed.subarray(0, sealed.length - TAG_BYTES)),
    decipher.final(),
  ]);
}

/** The header (the picture's record, as JSON) in front of the picture bytes, so both are sealed together. */
function packPayload(header: unknown, bytes: Uint8Array): Buffer {
  const head = Buffer.from(JSON.stringify(header), "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(head.length, 0);
  return Buffer.concat([length, head, Buffer.from(bytes)]);
}

function unpackPayload(buf: Buffer): { header: unknown; bytes: Uint8Array } {
  if (buf.length < 4) throw new Error("sealed media payload is too short");
  const n = buf.readUInt32BE(0);
  if (4 + n > buf.length) throw new Error("sealed media header is cut short");
  return {
    header: JSON.parse(buf.subarray(4, 4 + n).toString("utf8")),
    bytes: new Uint8Array(buf.subarray(4 + n)),
  };
}

/**
 * Seals one picture to every recipient. Refuses when there is no recipient, so no picture is ever kept in clear for want of a
 * device key. The ephemeral key of each wrap is discarded here: after this returns, nothing on the host can open the result.
 */
export function sealMedia(input: {
  id: string;
  header: unknown;
  bytes: Uint8Array;
  recipients: MediaRecipient[];
}): SealedMedia {
  if (input.recipients.length === 0) throw new Error("media needs at least one recipient");
  const keys = new Map<string, Buffer>();
  for (const r of input.recipients) {
    const pub = Buffer.from(r.publicKey, "base64");
    if (pub.length !== 32) throw new Error("a recipient key must be 32 bytes");
    keys.set(mediaKeyId(pub), pub);
  }
  const cek = randomBytes(32);
  const nonce = randomBytes(12);
  const ct = aeadSeal(
    cek,
    nonce,
    packPayload(input.header, input.bytes),
    Buffer.from(`${BODY_AAD}|${input.id}`, "utf8"),
  );
  const recipients: MediaWrap[] = [];
  for (const [kid, pub] of keys) {
    const eph = generateKeyPairSync("x25519");
    const epk = Buffer.from(
      (eph.publicKey.export({ format: "jwk" }) as { x: string }).x,
      "base64url",
    );
    const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: publicKeyObject(pub) });
    const wn = randomBytes(12);
    const wk = aeadSeal(
      wrapKeyFor(shared, epk, pub),
      wn,
      cek,
      Buffer.from(`${WRAP_INFO}|${input.id}|${kid}`, "utf8"),
    );
    recipients.push({
      kid,
      epk: epk.toString("base64"),
      wn: wn.toString("base64"),
      wk: wk.toString("base64"),
    });
  }
  return {
    v: 1,
    alg: MEDIA_ALG,
    id: input.id,
    recipients,
    nonce: nonce.toString("base64"),
    ct: ct.toString("base64"),
  };
}

/** Opens a sealed picture for one device: its private and public key, raw 32 bytes each. */
export function openMedia(
  env: SealedMedia,
  recipient: { privateKey: Uint8Array; publicKey: Uint8Array },
): { header: unknown; bytes: Uint8Array } {
  if (env.v !== 1 || env.alg !== MEDIA_ALG) throw new Error("unknown sealed media format");
  const kid = mediaKeyId(recipient.publicKey);
  const wrap = env.recipients.find((w) => w.kid === kid);
  if (!wrap) throw new Error("this device is not a recipient of this picture");
  const epk = Buffer.from(wrap.epk, "base64");
  const shared = diffieHellman({
    privateKey: privateKeyObject(recipient.privateKey),
    publicKey: publicKeyObject(epk),
  });
  const cek = aeadOpen(
    wrapKeyFor(shared, epk, recipient.publicKey),
    Buffer.from(wrap.wn, "base64"),
    Buffer.from(wrap.wk, "base64"),
    Buffer.from(`${WRAP_INFO}|${env.id}|${kid}`, "utf8"),
  );
  const payload = aeadOpen(
    cek,
    Buffer.from(env.nonce, "base64"),
    Buffer.from(env.ct, "base64"),
    Buffer.from(`${BODY_AAD}|${env.id}`, "utf8"),
  );
  return unpackPayload(payload);
}
