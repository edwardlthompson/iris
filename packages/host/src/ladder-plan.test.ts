import { describe, expect, it } from "vitest";
import { buildLadderPlan, COMPLICATION_TITLES } from "./ladder-plan.js";
import type { LadderModel } from "./model-ladder.js";
import { ladderInventory } from "./model-ladder.js";
import { canonicalModelKey, type AaCategoryLadders } from "./benchmark-ladder.js";

const QUOTA = {
  cursorLeft: 100,
  groups: { "ag-gemini": 100, "ag-claudegpt": 100 },
  claudeOn: true,
  antiOn: true,
  grokOn: true,
  poolOn: false,
};
const inventory = ladderInventory(QUOTA);
const funded = inventory.filter((m) => m.remainingPct > 0);

describe("buildLadderPlan", () => {
  it("lists every tier and every complication type", () => {
    const plan = buildLadderPlan(inventory, undefined);
    expect(plan.tiers.map((t) => t.tier)).toEqual(["savings", "balanced", "expensive"]);
    expect(plan.complications.map((c) => c.category)).toEqual(
      COMPLICATION_TITLES.map(([category]) => category),
    );
  });

  it("puts only funded models in each tier, at that tier", () => {
    const plan = buildLadderPlan(inventory, undefined);
    for (const t of plan.tiers) {
      for (const m of t.models) {
        expect(m.tier).toBe(t.tier);
        expect(funded.some((f) => f.id === m.id)).toBe(true);
      }
    }
  });

  it("reports AA as unavailable and gives null scores when no live ladders exist", () => {
    const plan = buildLadderPlan(inventory, undefined);
    expect(plan.aaAvailable).toBe(false);
    for (const c of plan.complications) for (const m of c.models) expect(m.aaScore).toBeNull();
  });

  it("lists Expensive models even when a cheaper tier scores higher", () => {
    const models = [
      { id: "m-sav", label: "Savings Star", leg: "pool", level: "savings", remainingPct: 100 },
      { id: "m-bal", label: "Balanced Star", leg: "pool", level: "balanced", remainingPct: 100 },
      { id: "m-exp", label: "Expensive Lag", leg: "pool", level: "expensive", remainingPct: 100 },
    ] as LadderModel[];
    const ladders = {
      aa_coding_agent: {
        [canonicalModelKey("Savings Star")]: 60,
        [canonicalModelKey("Balanced Star")]: 58.3,
        [canonicalModelKey("Expensive Lag")]: 38.9,
      },
    } as Partial<AaCategoryLadders>;
    const plan = buildLadderPlan(models, ladders);
    const expensive = plan.tiers.find((t) => t.tier === "expensive")!;
    expect(expensive.models.map((m) => m.id)).toEqual(["m-exp"]);
    expect(expensive.models[0]!.aaScore).toBe(38.9);
  });

  it("orders each complication by AA score, with unscored models last", () => {
    // A model whose canonical label no other funded model shares, so its AA score decides its place alone.
    const keyOf = (m: { label: string }) => canonicalModelKey(m.label);
    const top = funded.find((m) => funded.filter((o) => keyOf(o) === keyOf(m)).length === 1)!;
    const ladders = {
      aa_math: { [canonicalModelKey(top.label)]: 99 },
    } as Partial<AaCategoryLadders>;
    const plan = buildLadderPlan(inventory, ladders);
    expect(plan.aaAvailable).toBe(true);
    const math = plan.complications.find((c) => c.category === "aa_math")!;
    expect(math.models[0]!.id).toBe(top.id);
    expect(math.models[0]!.aaScore).toBe(99);
    const scores = math.models.map((m) => m.aaScore ?? -1);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });
});
