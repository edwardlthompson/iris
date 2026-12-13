import { describe, expect, it } from "vitest";
import { buildLadderPlan } from "./ladder-plan.js";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { tierCandidates, type RankedBotModel } from "./bot-router.js";
import type { LadderModel } from "./model-ladder.js";

describe("routing ladder lists every funded tier, even when a cheaper tier scores higher", () => {
  it("keeps the models that were Performance in Balanced, ordered by score", () => {
    const models: LadderModel[] = [
      { id: "m-bal", label: "Balanced Star", leg: "pool", level: "balanced", remainingPct: 100 },
      {
        id: "m-perf",
        label: "Performance Lag",
        leg: "pool",
        level: "balanced",
        remainingPct: 100,
      },
      { id: "m-max", label: "Max Star", leg: "pool", level: "expensive", remainingPct: 100 },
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
    const max = plan.tiers.find((t) => t.tier === "expensive")?.models || [];
    expect(bal.map((m) => m.id)).toEqual(["m-bal", "m-perf"]);
    expect(max.map((m) => m.id)).toEqual(["m-max"]);
  });

  it("orders the Balanced band by score, with no separate Performance band", () => {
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
        band: "balanced",
      },
    ];
    const picked = tierCandidates(ranked, "balanced");
    expect(picked.band).toBe("balanced");
    expect(picked.list.map((m) => m.modelId)).toEqual(["pool:bal", "pool:perf"]);
  });
});
