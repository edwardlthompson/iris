import { randomBytes } from "node:crypto";
import { xsalsa20poly1305 } from "@noble/ciphers/salsa.js";

const NONCE_LEN = 24;

/** Seals with a fresh random nonce. The layout is nonce(24) || tag(16) || ciphertext. */
export function seal(key: Uint8Array, plaintext: Uint8Array): Uint8Array {
  return sealWithNonce(key, new Uint8Array(randomBytes(NONCE_LEN)), plaintext);
}

/**
 * Seals with a chosen nonce. Only the shared vectors use it: a live message always gets a fresh nonce, and a
 * nonce must never repeat under one key.
 */
export function sealWithNonce(
  key: Uint8Array,
  nonce: Uint8Array,
  plaintext: Uint8Array,
): Uint8Array {
  if (nonce.length !== NONCE_LEN) throw new Error("nonce must be 24 bytes");
  const ciphertext = xsalsa20poly1305(key, nonce).encrypt(plaintext);
  const out = new Uint8Array(NONCE_LEN + ciphertext.length);
  out.set(nonce, 0);
  out.set(ciphertext, NONCE_LEN);
  return out;
}

export function open(key: Uint8Array, sealed: Uint8Array): Uint8Array {
  if (sealed.length < NONCE_LEN + 16) {
    throw new Error("sealed payload too short");
  }
  const nonce = sealed.subarray(0, NONCE_LEN);
  const ciphertext = sealed.subarray(NONCE_LEN);
  const aead = xsalsa20poly1305(key, nonce);
  return aead.decrypt(ciphertext);
}
