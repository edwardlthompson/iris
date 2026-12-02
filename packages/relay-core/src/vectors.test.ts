import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { proofFor, proofMatches, sessionKeyFor } from "./auth.js";
import { open, sealWithNonce } from "./crypto.js";

interface VectorCase {
  name: string;
  token: string;
  nonceHex: string;
  proofHex: string;
  sessionKeyHex: string;
  sealNonceHex: string;
  plaintext: string;
  sealedHex: string;
}

const file = JSON.parse(readFileSync(new URL("../test/vectors.json", import.meta.url), "utf8")) as {
  cases: VectorCase[];
};

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");

describe("shared control vectors, Node side", () => {
  it("has the cases the phone and the Android client also check", () => {
    expect(file.cases.map((c) => c.name)).toEqual([
      "status",
      "unicode-prompt",
      "long-prompt",
      "empty",
    ]);
  });

  for (const c of file.cases) {
    it(`reproduces ${c.name} exactly`, () => {
      expect(proofFor(c.token, c.nonceHex)).toBe(c.proofHex);
      expect(proofMatches(c.proofHex, c.token, c.nonceHex)).toBe(true);
      const key = sessionKeyFor(c.token, c.nonceHex);
      expect(hex(key)).toBe(c.sessionKeyHex);
      const sealed = sealWithNonce(
        key,
        Buffer.from(c.sealNonceHex, "hex"),
        new TextEncoder().encode(c.plaintext),
      );
      expect(hex(sealed)).toBe(c.sealedHex);
      expect(new TextDecoder().decode(open(key, Buffer.from(c.sealedHex, "hex")))).toBe(
        c.plaintext,
      );
    });
  }
});
