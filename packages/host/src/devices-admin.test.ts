import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { proofFor } from "@iris/relay-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cleanLabel,
  deviceIdOf,
  issueDeviceToken,
  listDeviceRecords,
  matchDeviceProof,
  pairedTokens,
  removeDeviceRecord,
} from "./devices.js";

describe("paired device records", () => {
  let root: string;
  let file: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-devices-"));
    file = join(root, "devices.json");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("gives each device a stable id that is not its token", async () => {
    const token = await issueDeviceToken(file, "Android 17 · CPH2655");
    const [record] = await listDeviceRecords(file);
    expect(record?.id).toBe(deviceIdOf(token));
    expect(record?.id).toMatch(/^[0-9a-f]{16}$/);
    expect(record?.id).not.toContain(token);
  });

  it("lists each device with its label and never with its token", async () => {
    const token = await issueDeviceToken(file, "Android 17 · CPH2655");
    const list = await listDeviceRecords(file);
    expect(list[0]).toMatchObject({ label: "Android 17 · CPH2655" });
    expect(JSON.stringify(list)).not.toContain(token);
  });

  it("removes exactly one device, and its token no longer pairs", async () => {
    const keep = await issueDeviceToken(file, "Keep");
    const drop = await issueDeviceToken(file, "Drop");
    const removed = await removeDeviceRecord(deviceIdOf(drop), file);
    expect(removed).toMatchObject({ label: "Drop" });
    expect(await pairedTokens(file)).toEqual([keep]);
    const nonce = "ab".repeat(16);
    expect(await matchDeviceProof(proofFor(drop, nonce), nonce, file)).toBeNull();
  });

  it("returns null and changes nothing for an unknown id", async () => {
    await issueDeviceToken(file, "Only");
    const before = readFileSync(file, "utf8");
    expect(await removeDeviceRecord("0".repeat(16), file)).toBeNull();
    expect(readFileSync(file, "utf8")).toBe(before);
  });

  it("cleans a label: no control characters, at most 60 characters, and a default name", () => {
    expect(cleanLabel("Pho\u0000ne\n  ")).toBe("Phone");
    expect(cleanLabel("x".repeat(100))).toHaveLength(60);
    expect(cleanLabel(undefined)).toBe("Phone");
    expect(cleanLabel("   ")).toBe("Phone");
  });
});
