import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ImageStore, MAX_IMAGE_BYTES, type ImageReceipt } from "./image-store.js";

const receipt = (over: Partial<ImageReceipt> = {}): ImageReceipt => ({
  id: "img1",
  threadId: "t1",
  engineId: "e",
  model: null,
  seed: 1,
  width: 512,
  height: 512,
  steps: 20,
  seconds: 3,
  costUsd: 0,
  prompt: "a fox",
  sentPrompt: "a fox",
  contentMode: "safe",
  createdAt: 1_000,
  ...over,
});

const store = async () => new ImageStore(await mkdtemp(path.join(tmpdir(), "iris-img-")));

describe("ImageStore", () => {
  it("saves an image with its receipt and reads both back", async () => {
    const s = await store();
    await s.save(new Uint8Array([1, 2, 3]), receipt());
    expect((await s.receipt("img1"))?.prompt).toBe("a fox");
    const read = await s.read("img1");
    expect(read.ok && Array.from(read.bytes)).toEqual([1, 2, 3]);
  });

  it("lists one thread's images, newest first", async () => {
    const s = await store();
    await s.save(new Uint8Array([1]), receipt({ id: "a", createdAt: 1 }));
    await s.save(new Uint8Array([1]), receipt({ id: "b", createdAt: 2 }));
    await s.save(new Uint8Array([1]), receipt({ id: "c", threadId: "other" }));
    expect((await s.list("t1")).map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("refuses an id that could leave the folder", async () => {
    const s = await store();
    expect(await s.read("../secrets")).toEqual({ ok: false, reason: "Unknown image." });
    await expect(s.save(new Uint8Array([1]), receipt({ id: "../x" }))).rejects.toThrow(
      /bad image id/,
    );
  });

  it("says so when an image is gone, and when it is too large for the channel", async () => {
    const s = await store();
    expect(await s.read("nope")).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/no longer/),
    });
    await s.save(new Uint8Array([1]), receipt({ id: "big" }));
    const dir = (s as unknown as { dir: string }).dir;
    await writeFile(path.join(dir, "big.png"), new Uint8Array(MAX_IMAGE_BYTES + 1));
    expect(await s.read("big")).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/too large/),
    });
  });

  it("removes one image and its receipt", async () => {
    const s = await store();
    await s.save(new Uint8Array([1]), receipt({ id: "gone" }));
    expect(await s.remove("gone")).toBe(true);
    expect(await s.receipt("gone")).toBeNull();
    expect(await s.remove("gone")).toBe(false);
    expect(await s.remove("../x")).toBe(false);
  });

  it("prunes images past the keep window and keeps newer ones", async () => {
    const s = await store();
    const day = 86_400_000;
    await s.save(new Uint8Array([1]), receipt({ id: "old", createdAt: 0 }));
    await s.save(new Uint8Array([1]), receipt({ id: "new", createdAt: 40 * day }));
    expect(await s.prune(45 * day, 30)).toBe(1);
    expect(await s.receipt("old")).toBeNull();
    expect(await s.receipt("new")).not.toBeNull();
  });
});
