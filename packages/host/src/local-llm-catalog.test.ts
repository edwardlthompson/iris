import { describe, expect, it } from "vitest";
import {
  listFeasibleLocalModels,
  modelFits,
  pickTokenExhaustedFallback,
} from "./local-llm-catalog.js";
import type { HardwareReport } from "./image-hardware.js";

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

  it("uses free VRAM, not total: 32B is excluded on a 24 GB card with about 19 GB free", () => {
    const card = hw({ total: 24564, free: 19600 });
    const all = listFeasibleLocalModels(card, true);
    const big = all.find((m) => m.id === "qwen2.5-coder:32b");
    expect(big?.feasible).toBe(false);
    const feasible = listFeasibleLocalModels(card);
    expect(feasible.some((m) => m.id === "qwen2.5-coder:32b")).toBe(false);
    expect(feasible[0]?.id).toBe("qwen2.5-coder:14b");
    expect(feasible[0]?.isBestFallback).toBe(true);
    expect(pickTokenExhaustedFallback(card)?.id).toBe("qwen2.5-coder:14b");
  });

  it("lists models that do not fit after the ones that do, so an installed one can still be removed", () => {
    const card = hw({ total: 24564, free: 19600 });
    const all = listFeasibleLocalModels(card, true);
    const firstMiss = all.findIndex((m) => !m.feasible);
    expect(firstMiss).toBeGreaterThan(0);
    expect(all.slice(0, firstMiss).every((m) => m.feasible)).toBe(true);
    expect(all.slice(firstMiss).every((m) => !m.feasible)).toBe(true);
    expect(all.some((m) => m.id === "qwen2.5-coder:32b" && !m.feasible)).toBe(true);
  });

  it("keeps 32B when the card has enough free memory", () => {
    const big = hw({ total: 24564, free: 23000 });
    expect(listFeasibleLocalModels(big)[0]?.id).toBe("qwen2.5-coder:32b");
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
