import { describe, expect, it } from "vitest";
import type { HardwareReport } from "./image-hardware.js";
import { listFeasibleLocalModels } from "./local-llm-catalog.js";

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

describe("the local ladder's 27B entry is Qwen 3.6, installed from its smallest 4-bit Hugging Face build", () => {
  const ids = listFeasibleLocalModels(gpu(24576), true).map((m) => m.id);

  it("offers Qwen 3.6 27B from unsloth's IQ4_XS build", () => {
    expect(ids).toContain("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
  });

  it("no longer offers Qwen 3.5 27B, which the owner asked to replace", () => {
    expect(ids).not.toContain("qwen3.5:27b");
  });
});
