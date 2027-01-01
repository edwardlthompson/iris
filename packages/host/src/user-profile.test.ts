import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyUserProfileUpdate,
  formatUserProfilePrompt,
  learnFromUserMessage,
  readEncryptedUserProfile,
} from "./user-profile.js";

describe("encrypted user-profile & mirroring", () => {
  it("encrypts user profile at rest with AES-256-GCM and decrypts cleanly", () => {
    const prev = process.env.IRIS_HOME;
    const dir = mkdtempSync(join(tmpdir(), "iris-prof-"));
    process.env.IRIS_HOME = dir;
    try {
      applyUserProfileUpdate({
        displayName: "Edward",
        lifeNote: "Checks Thunderbird morning briefings at 8 AM",
        styleNote: "Prefer autonomous execution without asking permission for routine fixes",
        codingGoal: "Building Iris and TrendAlgo trading bot",
      });
      const encRaw = readFileSync(join(dir, "profiles", "default.enc.json"), "utf8");
      expect(encRaw).toContain('"alg": "aes-256-gcm"');
      expect(encRaw).not.toContain("Edward");
      expect(encRaw).not.toContain("TrendAlgo");

      const loaded = readEncryptedUserProfile("default");
      expect(loaded.displayName).toBe("Edward");
      expect(loaded.codingGoals).toContain("Building Iris and TrendAlgo trading bot");

      const prompt = formatUserProfilePrompt("default", { deviceType: "android", hour: 8 });
      expect(prompt).toContain("User: Edward");
      expect(prompt).toContain("Time: Morning");
      expect(prompt).toContain("Device: Android");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("mirrors warmth, bossy/subordinate dynamic, profanity, and repeated patterns", () => {
    const prev = process.env.IRIS_HOME;
    const dir = mkdtempSync(join(tmpdir(), "iris-prof-"));
    process.env.IRIS_HOME = dir;
    try {
      learnFromUserMessage(
        "Thank you so much, you're awesome! Please sync android and desktop.",
        "kind",
      );
      expect(readEncryptedUserProfile("kind").styleFingerprint.warmth).toBe("warm");
      expect(formatUserProfilePrompt("kind")).toContain("genuine warmth");

      // B-006: profanity and blunt tone need an explicit opt-in, so the test says the opt-in words.
      learnFromUserMessage("Okay to cuss. Be blunt, no fluff: do it now and sync.", "bossy");
      const b = readEncryptedUserProfile("bossy");
      expect(b.styleFingerprint.warmth).toBe("bossy_subordinate");
      expect(b.styleFingerprint.profanityAllowed).toBe(true);
      expect(formatUserProfilePrompt("bossy")).toContain("subordinate dynamic");
      expect(formatUserProfilePrompt("bossy")).toContain("profanity");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
