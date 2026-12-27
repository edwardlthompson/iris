import { describe, expect, it } from "vitest";
import type { HardwareReport } from "./image-hardware.js";
import { aaLocalModels, installRefOf, type AaCodingSnapshotRow } from "./aa-local-models.js";
import { rememberInstallRefs, resolveInstallRef } from "./local-install-refs.js";

const hw = {
  gpu: { name: "card", vendor: "nvidia", backend: "cuda", vramTotalMb: 24576, vramFreeMb: 24576 },
  ramMb: 65536,
  cpuCores: 16,
  arch: "x64",
  unifiedMemory: false,
  freeDiskMb: 900000,
  probedAt: Date.now(),
} as HardwareReport;

const built: AaCodingSnapshotRow = {
  name: "Qwen3.6 27B",
  score: 41.2,
  huggingFaceId: "Qwen/Qwen3.6-27B",
  paramsB: 27.8,
  build: {
    repo: "unsloth/Qwen3.6-27B-GGUF",
    quant: "IQ4_XS",
    bytes: 15440005344,
    source: "trusted quantizer",
  },
};

describe("an Artificial Analysis local model with a fitting build can be installed from Hugging Face", () => {
  it("names the Ollama reference for a build as hf.co/<repo>:<quant>", () => {
    expect(installRefOf(built.build!)).toBe("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
  });

  it("marks such a row installable, with its reference", () => {
    const [row] = aaLocalModels([built], hw);
    expect(row?.installable).toBe(true);
    expect(row?.installRef).toBe("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
  });

  it("marks the row installed when Ollama already lists its reference, and not otherwise", () => {
    const [on] = aaLocalModels(
      [built],
      hw,
      new Set(),
      new Set(["hf.co/unsloth/qwen3.6-27b-gguf:iq4_xs"]),
    );
    const [off] = aaLocalModels([built], hw, new Set(), new Set());
    expect(on?.installed).toBe(true);
    expect(off?.installed).toBe(false);
  });

  it("resolves the row's id to its reference only through the list the host last sent", () => {
    rememberInstallRefs(aaLocalModels([built], hw));
    const id = aaLocalModels([built], hw)[0]!.id;
    expect(resolveInstallRef(id)).toBe("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
    expect(resolveInstallRef("aa:never-listed")).toBeNull();
  });

  it("passes a catalog id straight through, since the catalog already names its Ollama tag", () => {
    expect(resolveInstallRef("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS")).toBe(
      "hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS",
    );
    expect(resolveInstallRef("gemma4:26b-a4b")).toBe("gemma4:26b-a4b");
  });
});
