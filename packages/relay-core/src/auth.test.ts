import { describe, expect, it } from "vitest";
import { newChallenge, proofFor, proofMatches, sessionKeyFor } from "./auth.js";

const TOKEN = "0123456789abcdef0123456789abcdef";
const OTHER = "ffffffffffffffffffffffffffffffff";

describe("@iris/relay-core challenge proof", () => {
  it("makes a 16-byte nonce with a 32-character hex form", () => {
    const { nonce, hex } = newChallenge();
    expect(nonce.length).toBe(16);
    expect(hex).toMatch(/^[0-9a-f]{32}$/);
  });

  it("accepts the proof made from its own token and nonce", () => {
    const { hex } = newChallenge();
    expect(proofMatches(proofFor(TOKEN, hex), TOKEN, hex)).toBe(true);
  });

  it("refuses a proof replayed against another nonce, or made with another token", () => {
    const a = newChallenge().hex;
    const b = newChallenge().hex;
    expect(proofMatches(proofFor(TOKEN, a), TOKEN, b)).toBe(false);
    expect(proofMatches(proofFor(OTHER, a), TOKEN, a)).toBe(false);
  });

  it("refuses anything that is not a 64-character hex proof", () => {
    const { hex } = newChallenge();
    expect(proofMatches("", TOKEN, hex)).toBe(false);
    expect(proofMatches("zz".repeat(32), TOKEN, hex)).toBe(false);
    expect(proofMatches(proofFor(TOKEN, hex).slice(0, 62), TOKEN, hex)).toBe(false);
  });

  it("derives a 32-byte session key that depends on the token and the nonce", () => {
    const { hex } = newChallenge();
    const key = sessionKeyFor(TOKEN, hex);
    expect(key.length).toBe(32);
    expect(Buffer.from(key).equals(Buffer.from(sessionKeyFor(TOKEN, hex)))).toBe(true);
    expect(Buffer.from(sessionKeyFor(TOKEN, newChallenge().hex)).equals(Buffer.from(key))).toBe(
      false,
    );
    expect(Buffer.from(sessionKeyFor(OTHER, hex)).equals(Buffer.from(key))).toBe(false);
  });
});
