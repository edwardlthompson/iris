import { testMedia } from "./media-test-phone.js";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FREE_IMAGE_MODELS } from "./image-models.js";
import { createImageService } from "./image-service.js";

/**
 * Makes one real test image per model through the Images service, using the ComfyUI server on this computer. It runs
 * only when IRIS_LIVE_COMFY=1, because it needs the server running and the model files on disk. Pictures are written
 * to IRIS_LIVE_OUT, or to a folder in the temp directory when that is not set.
 */
const mediaTest = testMedia();

const outDir = process.env.IRIS_LIVE_OUT ?? path.join(tmpdir(), "iris-live-images");
const PROMPT = "a lighthouse on a rocky coast at dawn, oil painting";
const PNG_SIGNATURE = "89504e470d0a1a0a";

describe.runIf(process.env.IRIS_LIVE_COMFY === "1")("ComfyUI live test images", () => {
  for (const model of FREE_IMAGE_MODELS.filter((m) => m.id === "sd15" || m.id === "sdxl-turbo")) {
    it(`makes a test image with ${model.label}`, async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "iris-live-"));
      const svc = createImageService({ ...mediaTest.options, dir });
      const sent: Array<Record<string, unknown>> = [];
      const send = (reply: Record<string, unknown>) => void sent.push(reply);

      await svc.handle(
        {
          type: "image_generate",
          threadId: "live",
          prompt: PROMPT,
          engine: "comfyui",
          model: model.fileName,
          width: 512,
          height: 512,
        },
        send,
      );
      expect(sent.find((m) => m.type === "image_error")).toBeUndefined();
      const done = sent.find((m) => m.type === "image_done") as
        { receipts: Array<{ id: string; engineId: string; model: string | null }> } | undefined;
      expect(done?.receipts[0]).toMatchObject({ engineId: "comfyui", model: model.fileName });

      await svc.handle({ type: "image_get", id: done?.receipts[0]?.id ?? "" }, send);
      const data = sent.find((m) => m.type === "image_data") as { base64: string } | undefined;
      const png = Buffer.from(data?.base64 ?? "", "base64");
      expect(png.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);

      await mkdir(outDir, { recursive: true });
      await writeFile(path.join(outDir, `${model.id}.png`), png);
    }, 900_000);
  }
});
