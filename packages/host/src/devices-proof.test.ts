import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newChallenge, proofFor } from "@iris/relay-core";
import { deviceTokenOk, issueDeviceToken, matchDeviceProof } from "./devices.js";

describe("device proofs", () => {
  let root: string;
  let file: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-devices-"));
    file = join(root, "devices.json");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("returns the device whose token made the proof, and null for anyone else", async () => {
    await issueDeviceToken(file);
    const phone = await issueDeviceToken(file);
    const { hex } = newChallenge();
    const match = await matchDeviceProof(proofFor(phone, hex), hex, file);
    expect(match?.token).toBe(phone);
    expect(await matchDeviceProof(proofFor("f".repeat(32), hex), hex, file)).toBeNull();
    expect(await matchDeviceProof("00".repeat(32), hex, file)).toBeNull();
  });

  it("checks a stored token with a constant-time compare, and rejects a token that is not stored", async () => {
    const token = await issueDeviceToken(file);
    expect(await deviceTokenOk(token, file)).toBe(true);
    // Change the last character to a different one, so the altered token is never the same as the stored one.
    const other = token[31] === "0" ? "1" : "0";
    expect(await deviceTokenOk(token.slice(0, 31) + other, file)).toBe(false);
  });
});
