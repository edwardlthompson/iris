import { describe, expect, it } from "vitest";
import { aaLocalModels, aaLocalRowsFromSnapshot } from "./aa-local-models.js";
import type { HardwareReport } from "./image-hardware.js";

// The phone writes the benchmark snapshot. These tests read it the way the host does, through the snapshot reader,
// so a row the reader drops (or a field it strips) fails here even when the list builder itself is correct.

const gpu24 = (): HardwareReport =>
  ({
    gpu: {
      name: "RTX 4090",
      vendor: "nvidia",
      backend: "cuda",
      vramTotalMb: 24564,
      vramFreeMb: 24564,
    },
    ramMb: 524288,
    cpuCores: 32,
    arch: "x64",
    unifiedMemory: false,
    freeDiskMb: 2000000,
    probedAt: Date.now(),
  }) as HardwareReport;

const snapshot = {
  aaLocal: [
    {
      name: "Qwen: Qwen3.5-27B",
      score: null,
      indexed: false,
      cost: 0,
      huggingFaceId: "Qwen/Qwen3.5-27B",
      paramsB: 27.78,
      build: {
        repo: "unsloth/Qwen3.5-27B-GGUF",
        quant: "IQ4_XS",
        bytes: 14977484704,
        source: "trusted quantizer",
      },
    },
    {
      name: "DeepSeek: DeepSeek V4.1 Flash 1214",
      score: 40,
      indexed: true,
      cost: 0,
      huggingFaceId: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
      paramsB: 763.21,
      build: {
        repo: "unsloth/DeepSeek-V4.1-Flash-1214-GGUF",
        quant: "UD-Q4_K_XL",
        bytes: 506851760870,
      },
    },
    {
      name: "Meta: Muse Glimmer 1.5",
      score: 31,
      indexed: true,
      cost: 0,
      huggingFaceId: "meta-models/Muse-Glimmer-1.5-30B",
      paramsB: 29.78,
      build: { repo: "meta-models/Muse-Glimmer-1.5-30B-GGUF", quant: "Q4_K", bytes: 15686273440 },
    },
  ],
  aaCoding: [
    { name: "Qwen: Qwen3.5-27B", score: 32.2, huggingFaceId: "Qwen/Qwen3.5-27B", paramsB: 27.78 },
  ],
};

describe("the snapshot reader keeps every AA-tested local row, with its build and coding score", () => {
  it("keeps an unscored local row (score null) instead of dropping it", () => {
    // The reader keeps the snapshot's own order, so compare the set of names rather than their order.
    const names = aaLocalRowsFromSnapshot(snapshot)
      .map((r) => r.name)
      .sort();
    expect(names).toEqual(
      ["DeepSeek: DeepSeek V4.1 Flash 1214", "Meta: Muse Glimmer 1.5", "Qwen: Qwen3.5-27B"].sort(),
    );
  });

  it("passes the measured build through, so an unscored row gets an install reference and a measured size", () => {
    const qwen = aaLocalModels(aaLocalRowsFromSnapshot(snapshot), gpu24()).find(
      (m) => m.label === "Qwen: Qwen3.5-27B",
    )!;
    expect(qwen.installRef).toBe("hf.co/unsloth/Qwen3.5-27B-GGUF:IQ4_XS");
    expect(qwen.installable).toBe(true);
    expect(qwen.sizeEstimated).toBe(false);
    expect(qwen.diskGb).toBe(15);
    expect(qwen.feasible).toBe(true);
    expect(qwen.aaScore).toBeNull();
  });

  it("gives an indexed row with a build a measured size, and says when it is too big for the card", () => {
    const ds = aaLocalModels(aaLocalRowsFromSnapshot(snapshot), gpu24()).find(
      (m) => m.label === "DeepSeek: DeepSeek V4.1 Flash 1214",
    )!;
    expect(ds.installable).toBe(true);
    expect(ds.diskGb).toBe(506.9);
    expect(ds.sizeEstimated).toBe(false);
    expect(ds.feasible).toBe(false);
    expect(ds.tooBig).toBe(true);
  });

  it("gives Muse Glimmer 1.5 an install reference and a measured size that fits the card", () => {
    const muse = aaLocalModels(aaLocalRowsFromSnapshot(snapshot), gpu24()).find(
      (m) => m.label === "Meta: Muse Glimmer 1.5",
    )!;
    expect(muse.installRef).toBe("hf.co/meta-models/Muse-Glimmer-1.5-30B-GGUF:Q4_K");
    expect(muse.diskGb).toBe(15.7);
    expect(muse.feasible).toBe(true);
    expect(muse.installable).toBe(true);
  });

  it("carries the AA coding-agent score onto the matching local row as codingScore", () => {
    const qwen = aaLocalModels(aaLocalRowsFromSnapshot(snapshot), gpu24()).find(
      (m) => m.label === "Qwen: Qwen3.5-27B",
    )!;
    expect(qwen.codingScore).toBe(32.2);
    const muse = aaLocalModels(aaLocalRowsFromSnapshot(snapshot), gpu24()).find(
      (m) => m.label === "Meta: Muse Glimmer 1.5",
    )!;
    expect(muse.codingScore).toBeNull();
  });

  it("drops a build that is malformed, and keeps the row with no install source", () => {
    const bad = {
      aaLocal: [
        {
          name: "Bad Build",
          score: null,
          huggingFaceId: "org/bad",
          paramsB: 8,
          build: { repo: "org/x", quant: "Q4", bytes: -1 },
        },
      ],
    };
    const row = aaLocalModels(aaLocalRowsFromSnapshot(bad), gpu24()).find(
      (m) => m.label === "Bad Build",
    )!;
    expect(row.installRef).toBeNull();
    expect(row.installable).toBe(false);
    expect(row.sizeEstimated).toBe(true);
  });
});
