import { describe, expect, it } from "vitest";
import { listFeasibleLocalModels, pickTokenExhaustedFallback } from "./local-llm-catalog.js";
import type { HardwareReport } from "./image-hardware.js";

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
    };
    const list = listFeasibleLocalModels(smallHw);
    expect(list.every((m) => m.feasible)).toBe(true);
    expect(list.some((m) => m.id === "qwen2.5-coder:32b")).toBe(false);
    expect(list[0].isBestFallback).toBe(true);
    for (let i = 1; i < list.length; i++) {
      expect(list[i - 1].backrestScore).toBeGreaterThanOrEqual(list[i].backrestScore);
    }
    expect(pickTokenExhaustedFallback(smallHw)?.id).toBe(list[0].id);
  });
});
