import { describe, expect, it } from "vitest";
import {
  aaCodingRowsFromSnapshot,
  aaLocalModels,
  aaLocalRowsFromSnapshot,
  aaLocalSize,
} from "./aa-local-models.js";
import type { HardwareReport } from "./image-hardware.js";

const gpu = (vramTotalMb: number): HardwareReport =>
  ({
    gpu: { name: "card", vendor: "nvidia", backend: "cuda", vramTotalMb, vramFreeMb: vramTotalMb },
    ramMb: 32768,
    cpuCores: 8,
    arch: "x64",
    unifiedMemory: false,
    freeDiskMb: 500000,
    probedAt: Date.now(),
  }) as HardwareReport;

const cpuOnly = (ramMb: number): HardwareReport =>
  ({
    gpu: null,
    ramMb,
    cpuCores: 8,
    arch: "x64",
    unifiedMemory: false,
    freeDiskMb: 500000,
    probedAt: Date.now(),
  }) as HardwareReport;

const rows = [
  {
    name: "Qwen: Qwen3.5-27B",
    score: 32.2,
    cost: 1,
    huggingFaceId: "Qwen/Qwen3.5-27B",
    paramsB: 27.8,
  },
  {
    name: "GLM 4.5 Air",
    score: 20.5,
    cost: 1,
    huggingFaceId: "zai-org/GLM-4.5-Air",
    paramsB: 110.5,
  },
  {
    name: "Retired Open",
    score: 12.9,
    cost: 1,
    huggingFaceId: "org/old",
    paramsB: 31.6,
    retired: true,
  },
  { name: "Mystery Open", score: 5, cost: 1, huggingFaceId: "org/mystery", paramsB: null },
  { name: "Closed Model", score: 50, cost: 1 },
];

describe("every AA-scored local model", () => {
  it("lists only models whose weights are published, highest AA score first", () => {
    const labels = aaLocalModels(rows, gpu(24576)).map((m) => m.label);
    expect(labels).toEqual(["Qwen: Qwen3.5-27B", "GLM 4.5 Air", "Retired Open", "Mystery Open"]);
  });

  it("sizes a model from its parameter count at Q4, and adds context to the VRAM need", () => {
    expect(aaLocalSize(27.8)).toEqual({ diskGb: 17, vramGb: 19 });
    expect(aaLocalSize(null)).toBeNull();
    expect(aaLocalSize(0)).toBeNull();
  });

  it("marks a model too big only when its size is known and it does not fit", () => {
    const list = aaLocalModels(rows, gpu(24576));
    const byLabel = (label: string) => list.find((m) => m.label === label)!;
    expect(byLabel("Qwen: Qwen3.5-27B")).toMatchObject({
      feasible: true,
      tooBig: false,
      sizeKnown: true,
    });
    expect(byLabel("GLM 4.5 Air")).toMatchObject({
      feasible: false,
      tooBig: true,
      sizeKnown: true,
    });
    expect(byLabel("Mystery Open")).toMatchObject({
      feasible: false,
      tooBig: false,
      sizeKnown: false,
    });
  });

  it("judges a PC with no GPU by system RAM, the same rule as the catalog", () => {
    const list = aaLocalModels(rows, cpuOnly(32768));
    expect(list.find((m) => m.label === "Qwen: Qwen3.5-27B")?.feasible).toBe(true);
    expect(list.find((m) => m.label === "GLM 4.5 Air")?.tooBig).toBe(true);
  });

  it("skips a model the Iris catalog already lists, so it appears once", () => {
    const labels = aaLocalModels(rows, gpu(24576), new Set(["qwen 3.5 27b"])).map((m) => m.label);
    expect(labels).not.toContain("Qwen: Qwen3.5-27B");
    expect(labels).toContain("GLM 4.5 Air");
  });

  it("keeps a retired model, marked, so its score is not silently dropped", () => {
    const retired = aaLocalModels(rows, gpu(24576)).find((m) => m.label === "Retired Open");
    expect(retired?.retired).toBe(true);
  });

  it("gives no install source, since Iris has none for a model outside its catalog", () => {
    for (const m of aaLocalModels(rows, gpu(24576))) {
      expect(m.installed).toBe(false);
      expect(m.installable).toBe(false);
      // A size shown is an estimate; a model with no published count shows no size, so it is not flagged.
      expect(m.sizeEstimated).toBe(m.sizeKnown);
      expect(m.id.startsWith("aa:")).toBe(true);
    }
  });

  it("reads the coding rows out of the snapshot and drops anything malformed", () => {
    const parsed = aaCodingRowsFromSnapshot({
      aaCoding: [
        { name: "Good", score: 3, cost: 1, huggingFaceId: "a/b", paramsB: 8 },
        { name: "", score: 3 },
        { name: "No score", score: "x" },
        null,
      ],
    });
    expect(parsed.map((r) => r.name)).toEqual(["Good"]);
    expect(aaCodingRowsFromSnapshot(null)).toEqual([]);
    expect(aaCodingRowsFromSnapshot({})).toEqual([]);
  });

  it("reads the AA-tested local rows out of the snapshot, drops anything malformed, and ignores the coding rows", () => {
    const parsed = aaLocalRowsFromSnapshot({
      aaLocal: [
        { name: "Good", score: 3, cost: 1, huggingFaceId: "a/b", paramsB: 8 },
        { name: "", score: 3, huggingFaceId: "a/c" },
        { name: "No score", score: "x", huggingFaceId: "a/d" },
        { name: "Retired", score: 2, huggingFaceId: "a/e", paramsB: null, retired: true },
        null,
      ],
      aaCoding: [{ name: "Only coding", score: 9 }],
    });
    expect(parsed.map((r) => r.name)).toEqual(["Good", "Retired"]);
    expect(parsed.find((r) => r.name === "Retired")?.retired).toBe(true);
    expect(aaLocalRowsFromSnapshot(null)).toEqual([]);
    expect(aaLocalRowsFromSnapshot({ aaCoding: [] })).toEqual([]);
  });
});
