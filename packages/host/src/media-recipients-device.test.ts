import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addMediaRecipient,
  listMediaRecipients,
  removeMediaRecipientsFor,
} from "./media-recipients.js";

const KEY_A = Buffer.alloc(32, 7).toString("base64");
const KEY_B = Buffer.alloc(32, 9).toString("base64");

describe("picture keys remember the device that sent them", () => {
  let root: string;
  let file: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-recipients-"));
    file = join(root, "media-recipients.json");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("removes a device's picture key when the device is removed", async () => {
    await addMediaRecipient(KEY_A, file, "dev-1");
    expect(await removeMediaRecipientsFor("dev-1", file)).toBe(1);
    expect(await listMediaRecipients(file)).toEqual([]);
  });

  it("removes only the keys of the device that was removed", async () => {
    await addMediaRecipient(KEY_A, file, "dev-1");
    await addMediaRecipient(KEY_B, file, "dev-2");
    await removeMediaRecipientsFor("dev-1", file);
    expect(await listMediaRecipients(file)).toHaveLength(1);
  });

  it("links a key that a re-paired device sends again to that device", async () => {
    await addMediaRecipient(KEY_A, file, "old");
    const again = await addMediaRecipient(KEY_A, file, "new");
    expect(again.added).toBe(false);
    expect(await removeMediaRecipientsFor("new", file)).toBe(1);
  });
});
