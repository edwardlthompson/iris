// Sealed pictures on the phone: the host seals each picture to every paired device's X25519 key, and only this phone's
// private key opens it. The format is the one in packages/host/src/media-seal.ts; both read the same vector. Pure JavaScript
// on the vendored noble modules, because WebCrypto is not available on the plain-http LAN page.
import { x25519 } from "./vendor/noble-curves-1.9.7/esm/ed25519.js";
import { chacha20poly1305 } from "./vendor/noble-ciphers-1.3.0/chacha.js";
import { hkdf } from "./vendor/noble-hashes-1.8.0/hkdf.js";
import { sha256 } from "./vendor/noble-hashes-1.8.0/sha2.js";
import { bytesToHex, randomBytes } from "./vendor/noble-hashes-1.8.0/utils.js";

export const MEDIA_ALG = "x25519-hkdf-sha256/chacha20poly1305";
export const MEDIA_KEY_STORAGE = "iris.mediaKey.v1";
const WRAP_INFO = "iris-media-wrap-v1";
const BODY_AAD = "iris-media-v1";
const enc = (s) => new TextEncoder().encode(s);

export function bytesToBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(s);
}

export function base64ToBytes(b64) {
  const s = atob(String(b64));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

/** The first 16 hex digits of the SHA-256 of a public key: the same name the host gives a device. */
export function mediaKeyId(publicKey) {
  return bytesToHex(sha256(publicKey)).slice(0, 16);
}

/**
 * This phone's X25519 key pair. The private key is made once and kept in storage on the phone; it is never sent anywhere.
 * A stored key of the wrong length is replaced, which leaves any older picture unreadable (it was sealed to the old key).
 */
export function loadMediaKey(storage = globalThis.localStorage) {
  const stored = storage.getItem(MEDIA_KEY_STORAGE);
  let privateKey = stored ? base64ToBytes(stored) : null;
  if (!privateKey || privateKey.length !== 32) {
    privateKey = randomBytes(32);
    storage.setItem(MEDIA_KEY_STORAGE, bytesToBase64(privateKey));
  }
  return { privateKey, publicKey: x25519.getPublicKey(privateKey) };
}

export function mediaKeyPublicB64(keyPair) {
  return bytesToBase64(keyPair.publicKey);
}

function concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/** Splits the sealed payload: a 4-byte big-endian header length, the JSON header, then the picture bytes. */
function unpackPayload(buf) {
  if (buf.length < 4) throw new Error("sealed picture payload is too short");
  const n = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(0, false);
  if (4 + n > buf.length) throw new Error("sealed picture header is cut short");
  const header = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + n)));
  return { header, bytes: buf.slice(4 + n) };
}

/** Opens one sealed picture with this phone's key pair. Throws when the phone is not a recipient or anything was changed. */
export function openMediaEnvelope(env, keyPair) {
  if (!env || env.v !== 1 || env.alg !== MEDIA_ALG) throw new Error("unknown sealed picture format");
  const kid = mediaKeyId(keyPair.publicKey);
  const wrap = (env.recipients || []).find((w) => w.kid === kid);
  if (!wrap) throw new Error("this phone is not a recipient of this picture");
  const epk = base64ToBytes(wrap.epk);
  const shared = x25519.getSharedSecret(keyPair.privateKey, epk);
  const kek = hkdf(sha256, shared, concatBytes(epk, keyPair.publicKey), enc(WRAP_INFO), 32);
  const cek = chacha20poly1305(
    kek,
    base64ToBytes(wrap.wn),
    enc(`${WRAP_INFO}|${env.id}|${kid}`),
  ).decrypt(base64ToBytes(wrap.wk));
  const payload = chacha20poly1305(
    cek,
    base64ToBytes(env.nonce),
    enc(`${BODY_AAD}|${env.id}`),
  ).decrypt(base64ToBytes(env.ct));
  return unpackPayload(payload);
}
