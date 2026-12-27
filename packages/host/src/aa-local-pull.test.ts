import { describe, expect, it } from "vitest";
import { aaLocalModels, aaLocalRowsFromSnapshot } from "./aa-local-models.js";
import type { HardwareReport } from "./image-hardware.js";

// A build carries its pull status from the phone's snapshot. Only a build Ollama pulls gets an install reference. A build
// that Ollama cannot pull keeps its measured size, so the owner still sees what it weighs, but it cannot be installed.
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
        pull: "ollama",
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
        pull: "sharded",
      },
    },
    {
      name: "Meta: Muse Glimmer 1.5",
      score: 31,
      indexed: true,
      cost: 0,
      huggingFaceId: "meta-models/Muse-Glimmer-1.5-30B",
      paramsB: 29.78,
      build: {
        repo: "meta-models/Muse-Glimmer-1.5-30B-GGUF",
        quant: "Q4_K",
        bytes: 15686273440,
        pull: "no-tag",
      },
    },
    {
      name: "Older Snapshot Model",
      score: 20,
      indexed: true,
      cost: 0,
      huggingFaceId: "example/Older-Snapshot-Model",
      paramsB: 7,
      build: { repo: "example/Older-Snapshot-Model-GGUF", quant: "Q4_K_M", bytes: 4368438944 },
    },
    {
      name: "Unknown Status Model",
      score: 19,
      indexed: true,
      cost: 0,
      huggingFaceId: "example/Unknown-Status-Model",
      paramsB: 7,
      build: {
        repo: "example/Unknown-Status-Model-GGUF",
        quant: "Q4_K_M",
        bytes: 4368438944,
        pull: "unknown",
      },
    },
  ],
};

const find = (label: string) =>
  aaLocalModels(aaLocalRowsFromSnapshot(snapshot), gpu24()).find((m) => m.label === label)!;

describe("a no-tag build is installed by importing its GGUF file under an hf.co name", () => {
  it("a no-tag build (Muse Glimmer 1.5) gets an hf.co reference and the file it imports", () => {
    const muse = find("Meta: Muse Glimmer 1.5");
    expect(muse.installRef).toBe("hf.co/meta-models/Muse-Glimmer-1.5-30B-GGUF:Q4_K");
    expect(muse.installable).toBe(true);
    expect(muse.importFrom).toEqual({
      repo: "meta-models/Muse-Glimmer-1.5-30B-GGUF",
      quant: "Q4_K",
      bytes: 15686273440,
    });
    expect(muse.pull).toBe("no-tag");
    expect(muse.build?.quant).toBe("Q4_K");
    expect(muse.diskGb).toBe(15.7);
    expect(muse.sizeEstimated).toBe(false);
  });

  it("a pulled build has no import source, since Ollama pulls it by tag", () => {
    const qwen = find("Qwen: Qwen3.5-27B");
    expect(qwen.installable).toBe(true);
    expect(qwen.importFrom).toBeNull();
  });

  it("a sharded build (DeepSeek V4.1 Flash 1214) is not installable, and keeps its measured size", () => {
    const deepseek = find("DeepSeek: DeepSeek V4.1 Flash 1214");
    expect(deepseek.installable).toBe(false);
    expect(deepseek.pull).toBe("sharded");
    expect(deepseek.diskGb).toBeGreaterThan(500);
  });

  it("a build of unknown pull status is not installable either", () => {
    const unknown = find("Unknown Status Model");
    expect(unknown.installRef).toBeNull();
    expect(unknown.installable).toBe(false);
    expect(unknown.pull).toBe("unknown");
  });
});

describe("a build Ollama pulls keeps its install reference", () => {
  it("a pullable build gets hf.co/<repo>:<quant> and reports its pull status", () => {
    const qwen = find("Qwen: Qwen3.5-27B");
    expect(qwen.installRef).toBe("hf.co/unsloth/Qwen3.5-27B-GGUF:IQ4_XS");
    expect(qwen.installable).toBe(true);
    expect(qwen.pull).toBe("ollama");
  });

  it("a snapshot build from before the pull status existed stays installable, with no pull status", () => {
    const older = find("Older Snapshot Model");
    expect(older.installRef).toBe("hf.co/example/Older-Snapshot-Model-GGUF:Q4_K_M");
    expect(older.installable).toBe(true);
    expect(older.pull).toBeNull();
  });
});
