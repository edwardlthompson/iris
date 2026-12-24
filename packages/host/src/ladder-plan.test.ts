import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { resetAaTableCache } from "./aa-table.js";
import {
  buildLadderPlan,
  COMPLICATION_TITLES,
  difficultyIndex,
  frontierRungs,
  presetCeiling,
  rungCandidates,
  rungFailoverOrder,
} from "./ladder-plan.js";
import type { LadderModel } from "./model-ladder.js";
import { ladderInventory } from "./model-ladder.js";
import { canonicalModelKey, type AaCategoryLadders } from "./benchmark-ladder.js";

// The rungs below are locked to the 10 Dec 2026 prices. They are written to a fixture before anything is computed from
// the AA table, since the live snapshot moves daily: a test that read it would go red at every refresh. This runs at
// load, not in a hook, because one describe block computes its rungs while the file is collected.
const rungFixtureDir = mkdtempSync(path.join(tmpdir(), "iris-ladder-plan-"));
const rungSnapshotEnvBefore = process.env.IRIS_LADDER_SNAPSHOT;
const rungSnapshotFile = path.join(rungFixtureDir, "ladder-snapshot.json");
writeFileSync(
  rungSnapshotFile,
  JSON.stringify({
    savedAt: Date.now(),
    aaCoding: [
      { name: "Step 3.5 Flash", cost: 0.3, score: 32.6 },
      { name: "Gemma 4 31B", cost: 0.34, score: 33.3 },
      { name: "Qwen 3.6 Plus", cost: 1.95, score: 43.9 },
      { name: "GPT-6.1 Terra", cost: 5, score: 48.8 },
      { name: "Claude Sonnet 5.5", cost: 10, score: 52.8 },
      { name: "Gemini 4 Neon", cost: 15, score: 54 },
      { name: "GPT-6.2 Astra", cost: 40, score: 54.8 },
    ],
  }),
  "utf8",
);
process.env.IRIS_LADDER_SNAPSHOT = rungSnapshotFile;
resetAaTableCache();

afterAll(() => {
  if (rungSnapshotEnvBefore === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = rungSnapshotEnvBefore;
  resetAaTableCache();
  rmSync(rungFixtureDir, { recursive: true, force: true });
});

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
    expect(plan.tiers.map((t) => t.tier)).toEqual(["free", "savings", "balanced", "expensive"]);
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

// The 10 Dec 2026 coding table from the row. Labels are the AA names, so each model meets its AA price and score.
const CODING_TABLE = [
  { label: "Step 3.5 Flash", leg: "pool" as const, score: 32.6 },
  { label: "Gemma 4 31B", leg: "pool" as const, score: 33.3 },
  { label: "Qwen 3.6 Plus", leg: "pool" as const, score: 43.9 },
  { label: "GPT-6.1 Terra", leg: "pool" as const, score: 48.8 },
  { label: "Claude Sonnet 5.5", leg: "claude" as const, score: 52.8 },
  { label: "Gemini 4 Neon", leg: "antigravity" as const, score: 54 },
  { label: "GPT-6.2 Astra", leg: "pool" as const, score: 54.8 },
];
const codingModels = CODING_TABLE.map(
  (row, i) =>
    ({
      id: `fixture:${i}`,
      label: row.label,
      leg: row.leg,
      level: "balanced",
      quota: "fixture",
      remainingPct: 100,
    }) as LadderModel,
);
const codingLadder = {
  aa_coding_agent: Object.fromEntries(
    CODING_TABLE.map((row) => [canonicalModelKey(row.label), row.score]),
  ),
} as Partial<AaCategoryLadders>;
const codingAa = codingLadder.aa_coding_agent!;

describe("frontierRungs (the rung rule)", () => {
  it("locks the six coding rungs from the 10 Dec 2026 table", () => {
    const rungs = frontierRungs(rungCandidates(codingModels, codingAa));
    expect(rungs.map((r) => r.label)).toEqual([
      "Gemma 4 31B",
      "Qwen 3.6 Plus",
      "GPT-6.1 Terra",
      "Claude Sonnet 5.5",
      "Gemini 4 Neon",
      "GPT-6.2 Astra",
    ]);
    expect(rungs.map((r) => r.price)).toEqual([0.34, 1.95, 5, 10, 15, 40]);
    expect(rungs.map((r) => r.index)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("moves the top rung to Neon when Neon's score passes Astra's", () => {
    const boosted = { ...codingAa, [canonicalModelKey("Gemini 4 Neon")]: 55 };
    const rungs = frontierRungs(rungCandidates(codingModels, boosted));
    expect(rungs.at(-1)!.label).toBe("Gemini 4 Neon");
    expect(rungs.some((r) => r.label === "GPT-6.2 Astra")).toBe(false);
  });

  it("drops Neon when Astra costs less than Neon and scores higher", () => {
    const cheapAstra = rungCandidates(codingModels, codingAa).map((c) =>
      c.label === "GPT-6.2 Astra" ? { ...c, price: 12 } : c,
    );
    const rungs = frontierRungs(cheapAstra);
    // Neon costs more and scores less, so no frontier rule keeps it: Astra stays the top rung.
    expect(rungs.at(-1)!.label).toBe("GPT-6.2 Astra");
    expect(rungs.some((r) => r.label === "Gemini 4 Neon")).toBe(false);
  });

  it("keeps only models whose score is strictly higher than every cheaper model", () => {
    const rungs = frontierRungs([
      { label: "a", leg: "pool", score: 40, price: 1, funded: true },
      { label: "b", leg: "pool", score: 40, price: 2, funded: true },
      { label: "c", leg: "pool", score: 39, price: 3, funded: true },
    ]);
    expect(rungs.map((r) => r.label)).toEqual(["a"]);
  });

  it("collapses a weak step into the previous rung, keeping the higher score", () => {
    // $1 to $1.1 is under 1.25x, so the second model replaces the first.
    const rungs = frontierRungs([
      { label: "cheap", leg: "pool", score: 20, price: 1, funded: true },
      { label: "near", leg: "pool", score: 21, price: 1.1, funded: true },
      { label: "dear", leg: "pool", score: 60, price: 10, funded: true },
    ]);
    expect(rungs.map((r) => r.label)).toEqual(["near", "dear"]);
  });

  it("never collapses the dearest rung, so the failure step stays reachable", () => {
    const rungs = frontierRungs([
      { label: "mid", leg: "pool", score: 50, price: 10, funded: true },
      { label: "top", leg: "pool", score: 50.5, price: 30, funded: true },
    ]);
    expect(rungs.map((r) => r.label)).toEqual(["mid", "top"]);
  });

  it("leaves out models with no AA price or no AA score", () => {
    const rungs = frontierRungs(
      rungCandidates(
        [
          ...codingModels,
          {
            id: "x",
            label: "Unpriced Thing",
            leg: "pool",
            level: "balanced",
            quota: "x",
            remainingPct: 100,
          } as LadderModel,
        ],
        codingAa,
      ),
    );
    expect(rungs.some((r) => r.label === "Unpriced Thing")).toBe(false);
  });
});

describe("difficulty, caps and failover over rungs", () => {
  const rungs = frontierRungs(rungCandidates(codingModels, codingAa));
  const labelAt = (i: number) => rungs[i]?.label;

  it("maps difficulty 1 to 5 onto the rungs as the row sets out", () => {
    const at = (d: number, deepest = false) =>
      labelAt(difficultyIndex(rungs, d, { deepest, asksForDepth: false }));
    expect(at(1)).toBe("Gemma 4 31B");
    expect(at(2)).toBe("Qwen 3.6 Plus");
    expect(at(3)).toBe("Claude Sonnet 5.5");
    expect(at(4)).toBe("Gemini 4 Neon");
    expect(at(5)).toBe("Gemini 4 Neon");
    expect(at(5, true)).toBe("GPT-6.2 Astra");
  });

  it("takes the dearest rung at difficulty 5 when the user asks for depth", () => {
    const idx = difficultyIndex(rungs, 5, { deepest: false, asksForDepth: true });
    expect(labelAt(idx)).toBe("GPT-6.2 Astra");
  });

  it("clips Savings under $1.50, Balanced under $5 and Expensive at the difficulty-4 rung", () => {
    expect(labelAt(presetCeiling(rungs, "savings", { deepest: false, asksForDepth: false }))).toBe(
      "Gemma 4 31B",
    );
    expect(labelAt(presetCeiling(rungs, "balanced", { deepest: false, asksForDepth: false }))).toBe(
      "Qwen 3.6 Plus",
    );
    expect(
      labelAt(presetCeiling(rungs, "expensive", { deepest: false, asksForDepth: false })),
    ).toBe("Gemini 4 Neon");
    expect(labelAt(presetCeiling(rungs, "expensive", { deepest: true, asksForDepth: false }))).toBe(
      "GPT-6.2 Astra",
    );
    expect(labelAt(presetCeiling(rungs, "auto", { deepest: false, asksForDepth: false }))).toBe(
      "GPT-6.2 Astra",
    );
  });

  it("fails over upward from the picked rung, then down", () => {
    const order = rungFailoverOrder(rungs, 4).map((r) => r.label);
    expect(order).toEqual([
      "Gemini 4 Neon",
      "GPT-6.2 Astra",
      "Claude Sonnet 5.5",
      "GPT-6.1 Terra",
      "Qwen 3.6 Plus",
      "Gemma 4 31B",
    ]);
  });

  it("returns no rung for an empty ladder", () => {
    expect(difficultyIndex([], 3, { deepest: false, asksForDepth: false })).toBe(-1);
  });
});

describe("buildLadderPlan rungs for the bar", () => {
  it("gives each complication its rungs, with unfunded ones flagged and the caps", () => {
    const models = codingModels.map((m, i) => (i === 5 ? { ...m, remainingPct: 0 } : m));
    const plan = buildLadderPlan(models, codingLadder);
    const coding = plan.complications.find((c) => c.category === "aa_coding_agent")!;
    const neon = coding.rungs.find((r) => r.label === "Gemini 4 Neon")!;
    expect(neon.funded).toBe(false);
    expect(coding.rungs.find((r) => r.label === "Gemma 4 31B")!.funded).toBe(true);
    expect(coding.caps).toEqual({ savings: 1, balanced: 2, expensive: 5 });
    expect(coding.rungs[0]).not.toHaveProperty("model");
  });
});
