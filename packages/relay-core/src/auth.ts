import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

/** Label that keeps a proof for one purpose from being read as a proof for another. */
const AUTH_LABEL = "iris-auth|";
/** Label for the control-channel session key. Versioned, so a future format gets a new label. */
const CONTROL_INFO = "iris-control|v1";

export interface Challenge {
  nonce: Uint8Array;
  /** The nonce as lowercase hex: the form the host sends and the proof covers. */
  hex: string;
}

/** A fresh 16-byte challenge for one connection. */
export function newChallenge(): Challenge {
  const nonce = new Uint8Array(randomBytes(16));
  return { nonce, hex: Buffer.from(nonce).toString("hex") };
}

/**
 * The phone's answer to a challenge: HMAC-SHA256 keyed with the device token over "iris-auth|" plus the
 * nonce. The token itself is never sent, and a proof is only good for the nonce it answers.
 */
export function proofFor(token: string, nonceHex: string): string {
  return createHmac("sha256", Buffer.from(token, "utf8"))
    .update(AUTH_LABEL + nonceHex, "utf8")
    .digest("hex");
}

/** Constant-time check of a presented proof against one stored token. Anything malformed is a no. */
export function proofMatches(proof: string, token: string, nonceHex: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(proof)) return false;
  const expected = Buffer.from(proofFor(token, nonceHex), "hex");
  return timingSafeEqual(Buffer.from(proof, "hex"), expected);
}

/**
 * The key that seals control messages on one connection: HKDF-SHA256 over the token, salted with the
 * nonce, so every connection gets its own key and a recorded session is useless on another.
 */
export function sessionKeyFor(token: string, nonceHex: string): Uint8Array {
  const key = hkdfSync(
    "sha256",
    Buffer.from(token, "utf8"),
    Buffer.from(nonceHex, "hex"),
    CONTROL_INFO,
    32,
  );
  return new Uint8Array(key);
}
