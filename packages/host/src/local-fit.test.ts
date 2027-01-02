import { describe, expect, it } from "vitest";
import { MUSE_GLIMMER_1_5_30B } from "./llamacpp-catalog.js";
import { fitsLocalVram, isIntegratedGpuName, mlaKvCacheGb } from "./local-fit.js";

describe("quant-to-VRAM fit table (S93-02 / brief S92-02)", () => {
  it("reports ~19 GB for Q4_K_M on a dense 30B model matching Muse Glimmer's minFreeVramGb", () => {
    const res = fitsLocalVram({ paramsB: 30, quant: "Q4_K_M" }, 24);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.fits).toBe(true);
      expect(res.offload).toBe(false);
      expect(res.requiredVramGb).toBeGreaterThanOrEqual(19);
      expect(res.requiredVramGb).toBeLessThanOrEqual(20);
      expect(res.minFreeVramGb).toBe(MUSE_GLIMMER_1_5_30B.minFreeVramGb);
    }
  });

  it("fits a 320B-A18B MoE model on 24 GB with offload flagged using active parameters", () => {
    const res = fitsLocalVram({ paramsB: 320, activeParamsB: 18, quant: "Q4_K_M" }, 24);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.fits).toBe(true);
      expect(res.offload).toBe(true);
      expect(res.activeVramGb).toBeLessThan(24);
      expect(res.requiredVramGb).toBeGreaterThan(24);
    }
  });

  it("refuses unknown quant strings", () => {
    const res = fitsLocalVram({ paramsB: 30, quant: "Q99_BOGUS" }, 24);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain("Unknown quant");
  });

  it("enforces vLLM CUDA compute capability >= 7.0 floor and Windows multi-GPU VRAM pooling (llmfit v1.1.28)", () => {
    const oldGpu = fitsLocalVram(
      { paramsB: 7, quant: "Q4_K_M", backend: "vllm", computeCapability: 6.1 },
      12,
    );
    expect(oldGpu.ok).toBe(false);
    if (!oldGpu.ok) expect(oldGpu.reason).toMatch(/compute capability >= 7\.0/i);

    const dualGpu = fitsLocalVram({ paramsB: 30, quant: "Q4_K_M", gpuCount: 2 }, 12);
    expect(dualGpu.ok).toBe(true);
    if (dualGpu.ok) {
      expect(dualGpu.effectiveVramGb).toBe(24);
      expect(dualGpu.fits).toBe(true);
    }
  });

  it("treats Panther Lake Arc B390/B370 as integrated GPUs and sizes GLM-5.x KV as MLA (llmfit v1.1.28)", () => {
    expect(isIntegratedGpuName("Intel(R) Arc(TM) B390 GPU")).toBe(true);
    expect(isIntegratedGpuName("Intel Arc B370")).toBe(true);
    expect(isIntegratedGpuName("Intel Arc Pro B390")).toBe(true);
    expect(isIntegratedGpuName("Intel Arc Pro B370")).toBe(true);
    expect(isIntegratedGpuName("Intel Arc B390M")).toBe(false);
    expect(isIntegratedGpuName("Intel Arc B580")).toBe(false);
    expect(isIntegratedGpuName("Intel Arc Pro B70")).toBe(false);
    expect(isIntegratedGpuName("Intel Arc A380")).toBe(false);

    // GLM-5.x MLA: 61 layers * 4096 tokens * (512 + 64) * 1 byte ~= 0.141 GB (vs >6 GB per-head K+V).
    const mlaGb = mlaKvCacheGb({ layers: 61, contextTokens: 4096 });
    expect(mlaGb).toBeGreaterThan(0.1);
    expect(mlaGb).toBeLessThan(0.2);

    const fit = fitsLocalVram(
      { paramsB: 30, quant: "Q4_K_M", arch: "glm_moe_dsa", layers: 61, contextTokens: 4096 },
      20,
    );
    expect(fit.ok).toBe(true);
    if (fit.ok) expect(fit.requiredVramGb).toBeCloseTo(17.5, 1);
  });
});
