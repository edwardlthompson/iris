import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CHAT_IMAGE_LIMIT,
  attachedImagesNote,
  chatAttachmentDir,
  saveChatImages,
  skippedImagesNote,
  withImageTag,
} from "./chat-attachments.js";

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const PNG_B64 = PNG_BYTES.toString("base64");

describe("chat attachments", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-attach-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("writes an attached PNG to the attachment folder and returns its path", () => {
    const dir = chatAttachmentDir(root);
    const { paths, skipped } = saveChatImages(
      [{ data: PNG_B64, name: "shot.png", type: "image/png" }],
      dir,
    );
    expect(skipped).toBe(0);
    expect(paths).toHaveLength(1);
    const path = paths[0] ?? "";
    expect(path.startsWith(dir)).toBe(true);
    expect(path.endsWith(".png")).toBe(true);
    expect(readFileSync(path)).toEqual(PNG_BYTES);
  });

  it("skips anything that is not a supported image type", () => {
    const dir = chatAttachmentDir(root);
    const { paths, skipped } = saveChatImages(
      [
        { data: PNG_B64, type: "application/pdf" },
        { data: PNG_B64 },
        { data: "", type: "image/png" },
      ],
      dir,
    );
    expect(paths).toEqual([]);
    expect(skipped).toBe(3);
    expect(existsSync(dir)).toBe(false);
  });

  it("skips an image too large to keep rather than truncating it", () => {
    const dir = chatAttachmentDir(root);
    const huge = "A".repeat(1_500_001);
    expect(saveChatImages([{ data: huge, type: "image/png" }], dir)).toEqual({
      paths: [],
      skipped: 1,
    });
  });

  it("keeps at most the image limit per message", () => {
    const dir = chatAttachmentDir(root);
    const many = Array.from({ length: CHAT_IMAGE_LIMIT + 3 }, () => ({
      data: PNG_B64,
      type: "image/png",
    }));
    const { paths, skipped } = saveChatImages(many, dir);
    expect(paths).toHaveLength(CHAT_IMAGE_LIMIT);
    expect(skipped).toBe(3);
    expect(readdirSync(dir)).toHaveLength(CHAT_IMAGE_LIMIT);
  });

  it("returns nothing for a message with no images", () => {
    expect(saveChatImages(undefined, chatAttachmentDir(root))).toEqual({ paths: [], skipped: 0 });
    expect(attachedImagesNote([])).toBe("");
  });

  it("names every saved path in the prompt note so Claude can open it", () => {
    const note = attachedImagesNote(["/x/a.png", "/x/b.jpg"]);
    expect(note).toContain("2 images");
    expect(note).toContain("- /x/a.png");
    expect(note).toContain("- /x/b.jpg");
    expect(note).toContain("Read tool");
  });

  it("tags the chat turn with the image count, and nothing when there are none", () => {
    expect(withImageTag("what is this?", 2)).toBe("what is this?\n[2 images attached]");
    expect(withImageTag("what is this?", 1)).toBe("what is this?\n[1 image attached]");
    expect(withImageTag("hello", 0)).toBe("hello");
  });

  it("tells Claude when attached images were not kept, and says nothing when all were", () => {
    expect(skippedImagesNote(0)).toBe("");
    expect(skippedImagesNote(1)).toContain("1 attached image was not kept");
    expect(skippedImagesNote(2)).toContain("2 attached images were not kept");
  });
});
