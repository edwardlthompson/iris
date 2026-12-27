import { describe, expect, it } from "vitest";
import { MUSE_GLIMMER_1_5_30B } from "./llamacpp-catalog.js";
import { fitsLocalVram } from "./local-fit.js";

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
});
