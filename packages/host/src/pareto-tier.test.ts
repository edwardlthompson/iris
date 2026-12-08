import { describe, expect, it } from "vitest";
import { buildLadderPlan } from "./ladder-plan.js";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { tierCandidates, type RankedBotModel } from "./bot-router.js";
import type { LadderModel } from "./model-ladder.js";

describe("Pareto tier dominance (never pick weaker higher band over stronger lower band)", () => {
  it("excludes performance models that score below the best balanced model in buildLadderPlan", () => {
    const models: LadderModel[] = [
      { id: "m-bal", label: "Balanced Star", leg: "pool", level: "balanced", remainingPct: 100 },
      {
        id: "m-perf",
        label: "Performance Lag",
        leg: "pool",
        level: "performance",
        remainingPct: 100,
      },
      { id: "m-max", label: "Max Star", leg: "pool", level: "max", remainingPct: 100 },
    ] as LadderModel[];
    const ladders = {
      aa_coding_agent: {
        [canonicalModelKey("Balanced Star")]: 78,
        [canonicalModelKey("Performance Lag")]: 71,
        [canonicalModelKey("Max Star")]: 85,
      },
    };
    const plan = buildLadderPlan(models, ladders as never);
    const bal = plan.tiers.find((t) => t.tier === "balanced")?.models || [];
    const perf = plan.tiers.find((t) => t.tier === "performance")?.models || [];
    const max = plan.tiers.find((t) => t.tier === "max")?.models || [];
    expect(bal.map((m) => m.id)).toEqual(["m-bal"]);
    expect(perf).toEqual([]);
    expect(max.map((m) => m.id)).toEqual(["m-max"]);
  });

  it("shifts tierCandidates down to balanced when balanced outscores performance", () => {
    const ranked: RankedBotModel[] = [
      {
        modelId: "pool:bal",
        name: "Bal",
        archetype: "reasoning",
        score: 82,
        costOutPerM: 1,
        signals: [],
        band: "balanced",
      },
      {
        modelId: "pool:perf",
        name: "Perf",
        archetype: "reasoning",
        score: 75,
        costOutPerM: 5,
        signals: [],
        band: "performance",
      },
    ];
    const picked = tierCandidates(ranked, "performance");
    expect(picked.band).toBe("balanced");
    expect(picked.list.map((m) => m.modelId)).toEqual(["pool:bal"]);
  });
});
