import { describe, expect, it } from "vitest";
import { isSafeFileName } from "./image-install.js";
import { FREE_IMAGE_MODELS } from "./image-models.js";

describe("free image models the installer can fetch", () => {
  it("lists the single-checkpoint models the ComfyUI adapter can already load", () => {
    expect(FREE_IMAGE_MODELS.map((m) => m.fileName)).toEqual([
      "flux2_dev_fp8mixed.safetensors",
      "flux1-krea-dev_fp8_scaled.safetensors",
      "CyberRealistic_Flux_V2.1_AIO.safetensors",
      "flux1-dev-fp8.safetensors",
      "flux1-schnell-fp8.safetensors",
      "sd3.5_large_fp8_scaled.safetensors",
      "RealVisXL_V5.0_fp16.safetensors",
      "Juggernaut-XL_v9_RunDiffusionPhoto_v2.safetensors",
      "DreamShaperXL_Turbo_v2_1.safetensors",
      "sd_xl_base_1.0.safetensors",
      "sd_xl_turbo_1.0_fp16.safetensors",
      "v1-5-pruned-emaonly.safetensors",
      "sd_turbo.safetensors",
    ]);
  });

  it("uses the published size and SHA-256 for every file, from a Hugging Face resolve URL", () => {
    for (const m of FREE_IMAGE_MODELS) {
      expect(m.sha256, m.id).toMatch(/^[0-9a-f]{64}$/);
      expect(m.bytes, m.id).toBeGreaterThan(1024 ** 3);
      expect(m.url, m.id).toMatch(/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/main\//);
      expect(m.url.endsWith(m.fileName), m.id).toBe(true);
      expect(isSafeFileName(m.fileName), m.id).toBe(true);
      expect(m.license.length, m.id).toBeGreaterThan(0);
    }
  });

  it("keeps ids and file names unique", () => {
    expect(new Set(FREE_IMAGE_MODELS.map((m) => m.id)).size).toBe(FREE_IMAGE_MODELS.length);
    expect(new Set(FREE_IMAGE_MODELS.map((m) => m.fileName)).size).toBe(FREE_IMAGE_MODELS.length);
  });
});
