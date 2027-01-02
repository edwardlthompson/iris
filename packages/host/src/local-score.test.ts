import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { frontierRungs, rungCandidates } from "./ladder-plan.js";
import {
  computeLocalScore,
  effectiveSharedMemoryGb,
  isAuxiliaryDraftHead,
  isOfficialGgufMaker,
  isUnsupportedLlamaCppArch,
  readLocalScoreCache,
  resolveLocalScore,
  saveLocalScore,
  setLocalScoreOverride,
} from "./local-score.js";
import type { LadderModel } from "./model-ladder.js";

describe("local model scoring (S93-03 / whichllm MIT)", () => {
  let dir = "";
  let prevHome: string | undefined;

  beforeEach(() => {
    prevHome = process.env.IRIS_HOME;
    dir = mkdtempSync(join(tmpdir(), "iris-local-score-"));
    process.env.IRIS_HOME = dir;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    rmSync(dir, { recursive: true, force: true });
  });

  it("ranks fresh scores above stale ones and lets a manual override win", () => {
    const now = Date.UTC(2026, 11, 27);
    const fresh = computeLocalScore({ baseScore: 40, measuredAt: now, now });
    const stale = computeLocalScore({ baseScore: 40, measuredAt: now - 360 * 86_400_000, now });
    expect(fresh).toBe(40);
    expect(stale).toBeLessThan(fresh);
    const overridden = computeLocalScore({
      baseScore: 40,
      measuredAt: now - 360 * 86_400_000,
      now,
      manualOverride: 62.5,
    });
    expect(overridden).toBe(62.5);
  });

  it("caches scores on disk and preserves manual override across score refreshes", () => {
    saveLocalScore("llamacpp:muse-glimmer-1.5-30b", {
      score: 31,
      measuredAt: 1_700_000_000_000,
      source: "aa-local",
    });
    setLocalScoreOverride("llamacpp:muse-glimmer-1.5-30b", 48.2);
    saveLocalScore("llamacpp:muse-glimmer-1.5-30b", {
      score: 33,
      measuredAt: 1_700_000_100_000,
      source: "aa-local",
    });
    const cache = readLocalScoreCache();
    expect(cache["llamacpp:muse-glimmer-1.5-30b"]?.score).toBe(33);
    expect(cache["llamacpp:muse-glimmer-1.5-30b"]?.override).toBe(48.2);
    expect(resolveLocalScore("llamacpp:muse-glimmer-1.5-30b", cache)).toBe(48.2);
  });

  it("lets a scored local model earn a free rung while an unscored one stays off rungs", () => {
    const scoredLocal: LadderModel = {
      id: "llamacpp:muse-glimmer-1.5-30b",
      leg: "llamacpp",
      level: "free",
      label: "Muse Glimmer 1.5 30B",
      quota: "llamacpp",
      remainingPct: 100,
    };
    const unscoredLocal: LadderModel = {
      id: "ollama:custom-tiny",
      leg: "ollama",
      level: "free",
      label: "Local · Custom Tiny",
      quota: "ollama",
      remainingPct: 100,
    };
    const paid: LadderModel = {
      id: "pool:test-paid",
      leg: "pool",
      level: "savings",
      label: "Step 3.5 Flash",
      quota: "pool",
      score: 32.6,
      remainingPct: 100,
    };
    const cache = {
      "llamacpp:muse-glimmer-1.5-30b": { score: 31, measuredAt: Date.now(), source: "aa-local" },
    };
    const candidates = rungCandidates([scoredLocal, unscoredLocal, paid], undefined, cache);
    expect(candidates.map((c) => c.model.id)).toEqual(["llamacpp:muse-glimmer-1.5-30b"]);
    const rungs = frontierRungs(candidates, { collapse: false, includeFree: true });
    expect(rungs).toHaveLength(1);
    expect(rungs[0]?.price).toBe(0);
    expect(rungs[0]?.score).toBe(31);
  });

  it("includes the ten whichllm v0.6.12 makers, filters standalone draft heads, and avoids double-counting unified memory", () => {
    for (const id of [
      "meta-models/Muse-Glimmer-1.5-30B",
      "thinkingmachines/Inkling-2-Mini",
      "inclusionAI/Ling-3.2-air",
      "Nanbeige/Nanbeige4.3-33B",
      "tencent/Hy4-flash",
      "IFM/K2-Horizon",
      "LiquidAI/LFM3",
      "openbmb/MiniCPM5",
      "reflection/Beam",
      "CohereLabs/command-a",
    ]) {
      expect(isOfficialGgufMaker(id)).toBe(true);
    }
    expect(isOfficialGgufMaker("unknown-org/Mystery-7B")).toBe(false);

    expect(isAuxiliaryDraftHead("tencent/Qwen4-35B-A3B-DSpine2-b8")).toBe(true);
    expect(
      isAuxiliaryDraftHead("tencent/Qwen4-35B-A3B-DSpine2-b8", { hasGgufVariants: true }),
    ).toBe(false);
    expect(isUnsupportedLlamaCppArch("inkling")).toBe(true);
    expect(isUnsupportedLlamaCppArch("inkling2")).toBe(false);

    // Unified 16 GB Mac never double-counts GPU + RAM; AMD iGPU caps to mapped memory.
    expect(effectiveSharedMemoryGb({ ramGb: 16, unifiedMemory: true })).toBe(16);
    expect(effectiveSharedMemoryGb({ ramGb: 32, mappedGpuGb: 8 })).toBe(8);
    expect(effectiveSharedMemoryGb({ ramGb: 32, mappedGpuGb: 16, dedicatedVramGb: 8 })).toBe(8);
  });
});
