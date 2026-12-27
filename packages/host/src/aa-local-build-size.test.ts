import { describe, expect, it } from "vitest";
import { aaLocalModels } from "./aa-local-models.js";
import type { HardwareReport } from "./image-hardware.js";

const gpu = (vramTotalMb: number): HardwareReport =>
  ({
    gpu: { name: "card", vendor: "nvidia", backend: "cuda", vramTotalMb, vramFreeMb: vramTotalMb },
    ramMb: 65536,
    cpuCores: 16,
    arch: "x64",
    unifiedMemory: false,
    freeDiskMb: 900000,
    probedAt: Date.now(),
  }) as HardwareReport;

/** The one model a single-row list gives back; the test fails clearly when there is none. */
const onlyModel = (rows: ReturnType<typeof aaLocalModels>) => {
  const [m] = rows;
  if (!m) throw new Error("expected one model row");
  return m;
};

describe("a local model's size comes from its 4-bit build when the snapshot records one", () => {
  const built = {
    name: "Built Model",
    score: 40,
    huggingFaceId: "org/built",
    paramsB: 27,
    build: {
      repo: "x/built-GGUF",
      quant: "IQ4_XS",
      bytes: 14977484704,
      source: "trusted quantizer",
    },
  };

  it("sizes the model from the build's measured bytes, with the context cache on top", () => {
    const m = onlyModel(aaLocalModels([built], gpu(24576)));
    expect(m.diskGb).toBe(15);
    expect(m.vramGb).toBe(17);
    expect(m.sizeEstimated).toBe(false);
  });

  it("names the build the size came from", () => {
    const m = onlyModel(aaLocalModels([built], gpu(24576)));
    expect(m.build).toEqual({ repo: "x/built-GGUF", quant: "IQ4_XS", bytes: 14977484704 });
  });

  it("falls back to the parameter estimate for a row with no build", () => {
    const noBuild = {
      name: built.name,
      score: built.score,
      huggingFaceId: built.huggingFaceId,
      paramsB: built.paramsB,
    };
    const m = onlyModel(aaLocalModels([noBuild], gpu(24576)));
    expect(m.diskGb).toBeCloseTo(27 * 0.61, 1);
    expect(m.sizeEstimated).toBe(true);
    expect(m.build).toBeNull();
  });
});
