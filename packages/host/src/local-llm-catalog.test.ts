import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAaTableCache } from "./aa-table.js";
import {
  findBetterLocalModelUpgrade,
  listFeasibleLocalModels,
  modelFits,
  pickTokenExhaustedFallback,
} from "./local-llm-catalog.js";
import { ladderInventory } from "./model-ladder.js";
import { buildLadderPlan } from "./ladder-plan.js";
import type { HardwareReport } from "./image-hardware.js";

// The AA scores and prices below come from a frozen copy of the snapshot's coding rows, so the daily refresh cannot
// move them. The live file is read only by the app.
const FROZEN_AA = fileURLToPath(new URL("../fixtures/aa-coding-snapshot.json", import.meta.url));
let savedSnapshotEnv: string | undefined;
beforeAll(() => {
  savedSnapshotEnv = process.env.IRIS_LADDER_SNAPSHOT;
  process.env.IRIS_LADDER_SNAPSHOT = FROZEN_AA;
  resetAaTableCache();
});
afterAll(() => {
  if (savedSnapshotEnv === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = savedSnapshotEnv;
  resetAaTableCache();
});

const hw = (over: Partial<HardwareReport> & { free?: number; total?: number }): HardwareReport => {
  const { free, total, ...rest } = over;
  return {
    gpu:
      total !== undefined
        ? { name: "card", vendor: "nvidia", vramTotalMb: total, vramFreeMb: free ?? total }
        : null,
    ramMb: 32768,
    cpuCores: 8,
    arch: "x64",
    unifiedMemory: false,
    freeDiskMb: 500000,
    probedAt: Date.now(),
    ...rest,
  };
};

describe("local LLM discovery, Backrest sorting, and hardware feasibility", () => {
  it("filters by VRAM/RAM, sorts highest Backrest first, and marks best fallback", () => {
    const smallHw: HardwareReport = {
      gpu: { name: "GTX", vramTotalMb: 6144, vramFreeMb: 5000, vendor: "nvidia", backend: "cuda" },
      ramMb: 8192,
      cpuCores: 8,
      arch: "x64",
      unifiedMemory: false,
      freeDiskMb: 50000,
      probedAt: Date.now(),
    } as HardwareReport;
    const list = listFeasibleLocalModels(smallHw);
    expect(list.every((m) => m.feasible)).toBe(true);
    expect(list.some((m) => m.id === "qwen2.5-coder:32b")).toBe(false);
    expect(list[0]?.isBestFallback).toBe(true);
    for (let i = 1; i < list.length; i++) {
      expect(list[i - 1]?.backrestScore ?? 0).toBeGreaterThanOrEqual(list[i]?.backrestScore ?? 0);
    }
    expect(pickTokenExhaustedFallback(smallHw)?.id).toBe(list[0]?.id);
  });

  it("uses total VRAM rather than free VRAM, so a loaded model does not disqualify others", () => {
    const card = hw({ total: 24564, free: 2856 });
    const all = listFeasibleLocalModels(card, true);
    const big = all.find((m) => m.id === "qwen2.5-coder:32b");
    expect(big?.feasible).toBe(true);
    const tooBig = all.find((m) => m.id === "hf.co/unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF");
    expect(tooBig?.feasible).toBe(false);
    const feasible = listFeasibleLocalModels(card);
    expect(feasible.some((m) => m.id === "qwen2.5-coder:32b")).toBe(true);
    expect(feasible[0]?.isBestFallback).toBe(true);
    expect(pickTokenExhaustedFallback(card)?.id).toBe(feasible[0]?.id);
  });

  it("lists models that do not fit after the ones that do, so an installed one can still be removed", () => {
    const card = hw({ total: 24564, free: 2856 });
    const all = listFeasibleLocalModels(card, true);
    const firstMiss = all.findIndex((m) => !m.feasible);
    expect(firstMiss).toBeGreaterThan(0);
    expect(all.slice(0, firstMiss).every((m) => m.feasible)).toBe(true);
    expect(all.slice(firstMiss).every((m) => !m.feasible)).toBe(true);
    expect(
      all.some((m) => m.id === "hf.co/unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF" && !m.feasible),
    ).toBe(true);
  });

  it("sorts feasible local models by highest AA score first, then Backrest score", () => {
    const big = hw({ total: 24564, free: 23000 });
    const list = listFeasibleLocalModels(big, false, {
      "qwen 4 35b a 3b": 16.1,
      "gemma 4 26b a 4b": 19.3,
      "qwen 3 6 27b": 32.2,
    });
    expect(list[0]?.id).toBe("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
    expect(list[0]?.aaScore).toBe(32.2);
    expect(list[1]?.id).toBe("gemma4:26b-a4b");
    expect(list[2]?.id).toBe("hf.co/davidondrej/Qwen4-35B-A3B-Cloudroom-GGUF");
    expect(list.some((m) => m.id === "qwen2.5-coder:32b")).toBe(true);
    expect(list.some((m) => m.uncensored === "Abliterated")).toBe(true);
  });

  it("recommends upgrading when a higher-scoring feasible local model beats installed models", () => {
    const big = hw({ total: 24564, free: 23000 });
    const up = findBetterLocalModelUpgrade(big, ["qwen2.5-coder:14b"], { "qwen 4 35b a 3b": 16.1 });
    expect(up?.recommended.id).toBe("hf.co/davidondrej/Qwen4-35B-A3B-Cloudroom-GGUF");
    expect(up?.currentBest?.id).toBe("qwen2.5-coder:14b");
  });

  it("includes Mistral 5 Nano with its AA Coding score and hardware footprint", () => {
    const rtx4090 = hw({ total: 24564, free: 23000 });
    const all = listFeasibleLocalModels(rtx4090, true);
    const mistral = all.find((m) => m.id === "hf.co/unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF");
    expect(mistral).toBeDefined();
    expect(mistral?.aaScore).toBe(31.1);
    expect(mistral?.vramGb).toBe(32);
    expect(mistral?.diskGb).toBe(28);
    expect(mistral?.feasible).toBe(false);
  });

  it("places installed and downloadable local models on the ladder and drops weaker paid models from the frontier", () => {
    const inv = ladderInventory({
      cursorLeft: 100,
      groups: {},
      claudeOn: false,
      antiOn: false,
      poolOn: true,
      poolModels: ["venice/qwen-3-5-9b", "venice/claude-opus-4-6"],
      ollamaModels: ["hf.co/davidondrej/Qwen4-35B-A3B-Cloudroom-GGUF", "dolphin3:8b"],
      ollamaAvailableModels: ["hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS"],
    });
    const localEntries = inv.filter((m) => m.leg === "ollama");
    expect(localEntries).toHaveLength(3);
    const plan = buildLadderPlan(inv, {
      aa_coding_agent: {
        "qwen 3 6 27b": 32.2,
        "qwen 4 35b a 3b": 25.0,
        "qwen 3 5 9b": 14.3,
        "claude opus 4 6": 47.4,
      },
    });
    const freeTier = plan.tiers.find((t) => t.tier === "free")!.models;
    const dlModel = freeTier.find((m) => m.label.includes("Qwen 3.6 27B"));
    expect(dlModel?.leg).toBe("ollama");
    expect(dlModel?.downloadable).toBe(true);
    const rungs = plan.complications[0]!.rungs;
    expect(rungs[0]?.leg).toBe("ollama");
    expect(rungs[0]?.price).toBe(0);
    // Paid venice/qwen-3-5-9b (score 14.3) is dominated by free local Qwen4 (score 25.0), so it must not be a rung.
    expect(rungs.some((r) => r.label.toLowerCase().includes("9b"))).toBe(false);
    expect(rungs[1]?.label).toContain("claude-opus-4-6");
  });

  it("judges by system RAM when no GPU is present", () => {
    expect(modelFits(12, hw({ ramMb: 15 * 1024 }))).toBe(false);
    expect(modelFits(12, hw({ ramMb: 20 * 1024 }))).toBe(true);
  });

  it("uses a 75% budget on unified memory", () => {
    const apple = hw({ ramMb: 32 * 1024, unifiedMemory: true });
    expect(modelFits(22, apple)).toBe(false);
    expect(modelFits(12, apple)).toBe(true);
  });
});
