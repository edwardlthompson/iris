import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCAL_IMAGE_LADDER } from "./image-ladder.js";
import { createGalleryThumbnail } from "./image-thumb.js";
import { comfyLaunchFlagsForTuning } from "./image-tuning.js";

describe("Wave 4 Image Studio polish & thumbnails (#126, #127)", () => {
  it("E-009 (#126): translates Tuning settings into ComfyUI CLI launch flags", () => {
    expect(
      comfyLaunchFlagsForTuning({ precision: "fp8", offload: "sequential", tiledDecode: true }),
    ).toEqual(["--lowvram", "--cpu-vae", "--fp8_e4m3fn-unet", "--use-split-cross-attention"]);
    expect(
      comfyLaunchFlagsForTuning({ precision: "fp16", offload: "none", tiledDecode: false }),
    ).toEqual(["--normalvram", "--force-fp16"]);
  });

  it("E-006 (#126): local image ladder keeps unique IDs and descending scores", () => {
    const ids = LOCAL_IMAGE_LADDER.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (let i = 1; i < LOCAL_IMAGE_LADDER.length; i += 1) {
      expect(LOCAL_IMAGE_LADDER[i - 1]!.score).toBeGreaterThanOrEqual(LOCAL_IMAGE_LADDER[i]!.score);
    }
  });

  it("E-042 (#127): generates and caches downscaled WEBP gallery thumbnail via Pillow", async () => {
    // 1x1 PNG
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const cacheDir = mkdtempSync(join(tmpdir(), "iris-thumb-"));
    try {
      const first = await createGalleryThumbnail(png1x1, { id: "sample1", maxPx: 128, cacheDir });
      expect(first.mime).toBe("image/webp");
      expect(first.bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(first.cached).toBe(false);
      const second = await createGalleryThumbnail(png1x1, { id: "sample1", maxPx: 128, cacheDir });
      expect(second.cached).toBe(true);
    } finally {
      rmSync(cacheDir, { recursive: true, force: true });
    }
  });
});
