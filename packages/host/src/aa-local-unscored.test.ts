import { describe, expect, it } from "vitest";
import { aaLocalModels, type AaCodingSnapshotRow } from "./aa-local-models.js";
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

describe("local models without an AA Intelligence Index stay listed, with no AA score", () => {
  it("lists an unscored model with a null score, after every indexed one", () => {
    const rows: AaCodingSnapshotRow[] = [
      { name: "Unscored Model", score: null, huggingFaceId: "org/unscored", paramsB: 27 },
      { name: "Indexed Model", score: 30, huggingFaceId: "org/indexed", paramsB: 14 },
    ];
    const out = aaLocalModels(rows, gpu(24576));
    expect(out.map((m) => m.label)).toEqual(["Indexed Model", "Unscored Model"]);
    expect(out[0]!.aaScore).toBe(30);
    expect(out[1]!.aaScore).toBeNull();
  });
});
