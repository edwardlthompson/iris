import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAaTableCache } from "./aa-table.js";
import { ladderInventory, legPriority, type LadderModel, type Quota } from "./model-ladder.js";

// AA rows from the snapshot of 2026-12-24, kept here so these tests do not move with the daily snapshot.
const AA_ROWS = [
  { name: "Anthropic: Claude Haiku 5.5", cost: 0.5, score: 33.9 },
  { name: "Anthropic: Claude Sonnet 5.5", cost: 10, score: 52.8 },
  { name: "Anthropic: Claude Opus 5.5", cost: 20, score: 53.2 },
  { name: "Anthropic: Claude Fable 5.2", cost: 40, score: 54.2 },
  { name: "OpenAI: GPT-6.2 Astra", cost: 40, score: 54.8 },
  { name: "OpenAI: GPT-6.2 Sol", cost: 10, score: 52.2 },
  { name: "OpenAI: GPT-5.3-Codex", cost: 14, score: 53 },
  { name: "Google: Gemini 4 Neon", cost: 15, score: 54 },
  { name: "Google: Gemini 4 Carbon", cost: 20, score: 52.9 },
  { name: "Google: Gemini 4 Hydrogen", cost: 7.5, score: 46.2 },
  { name: "Google: Gemini 3.8 Flash", cost: 3.75, score: 15.5 },
  { name: "OpenAI: gpt-oss-120b", cost: 0.6, score: 14.4 },
  { name: "SpaceXSI: Grok 4.7", cost: 6, score: 27.3 },
  { name: "Meta: Muse Wonder", cost: 20, score: 39.9 },
  { name: "Meta: Muse Spark 1.3", cost: 4.25, score: 24.4 },
  { name: "Meta: Muse Spark 1.2", cost: 4.25, score: 7.1 },
  { name: "Meta: Muse Spark 1.1", cost: 4.25, score: 6.1 },
  { name: "Meta: Muse Ember", cost: 0.5, score: 31.3 },
];

const fixtureDir = mkdtempSync(path.join(tmpdir(), "iris-model-ladder-tiers-"));
const savedSnapshotEnv = process.env.IRIS_LADDER_SNAPSHOT;

beforeAll(() => {
  const file = path.join(fixtureDir, "ladder-snapshot.json");
  writeFileSync(file, JSON.stringify({ savedAt: Date.now(), aaCoding: AA_ROWS }), "utf8");
  process.env.IRIS_LADDER_SNAPSHOT = file;
  resetAaTableCache();
});

afterAll(() => {
  if (savedSnapshotEnv === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = savedSnapshotEnv;
  resetAaTableCache();
  rmSync(fixtureDir, { recursive: true, force: true });
});

const ALL_ON: Quota = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
  museOn: true,
  codexOn: true,
};

// The tier of every row, from the model the row runs: its AA output price, else the provider's, else its name.
// The three rows marked "was" sat in the wrong tier before this change: their labels did not match AA by name.
const EXPECTED_TIER: Record<string, LadderModel["level"]> = {
  "claude:haiku-5.5": "savings",
  "claude:sonnet-5.5": "expensive",
  "claude:opus-5.5": "expensive",
  "claude:fable-5.2": "expensive",
  "ag:claude-opus-5.5:high": "expensive",
  "ag:claude-opus-5.5": "expensive",
  "ag:claude-sonnet-5.5": "expensive",
  "ag:claude": "expensive", // was balanced: it runs Claude Sonnet 5.5, named only by its picker label
  "ag:gemini-4-neon": "expensive",
  "ag:gemini-4-carbon": "expensive",
  "ag:gemini-4-hydrogen": "expensive",
  "ag:gemini-helium": "balanced", // not listed on AA yet; unpriced non-flash name falls into balanced
  "ag:gpt-oss-120b": "savings",
  "ag:flash": "balanced", // was savings: it runs Gemini 3.8 Flash at AA $3.75
  "grok-4.7:low": "expensive",
  "grok-4.7:medium": "expensive",
  "grok-4.7:high": "expensive",
  "grok-4.7:xhigh": "expensive",
  "grok-build:low": "expensive",
  "grok-build:medium": "expensive",
  "grok-build:high": "expensive",
  "grok-build:xhigh": "expensive",
  "muse:wonder": "expensive",
  "muse:spark-1.3": "balanced",
  "muse:spark-1.2": "balanced",
  "muse:spark-1.1": "balanced",
  "muse:ember-1.1": "savings", // was balanced: Meta lists Muse Ember 1.1 at $0.35 output
  "muse:ember-1.0": "savings",
  "codex:gpt-6.3-astra": "expensive", // not in AA; Codex and OpenAI list $40 output
  "codex:gpt-6.2-astra": "expensive",
  "codex:gpt-6.2-sol": "expensive",
  "codex:gpt-5.3-codex": "expensive",
};

describe("ladder tiers come from the model each row runs", () => {
  it("lists every row, each in the tier its price gives", () => {
    const rows = ladderInventory(ALL_ON);
    expect(rows.map((m) => m.id).sort()).toEqual(Object.keys(EXPECTED_TIER).sort());
    for (const m of rows) expect(m.level, m.id).toBe(EXPECTED_TIER[m.id]);
  });

  it("carries the AA score of the model a Codex row runs", () => {
    const astra = ladderInventory(ALL_ON).find((m) => m.id === "codex:gpt-6.2-astra");
    expect(astra?.score).toBe(54.8);
  });
});

describe("the Codex leg has its own rows", () => {
  it("lists the four Codex models in catalog order, unavailable while Codex is off", () => {
    const off = ladderInventory({ ...ALL_ON, codexOn: false }).filter((m) => m.leg === "codex");
    expect(off.map((m) => m.pickerLabel)).toEqual([
      "GPT-6.3 Astra",
      "GPT-6.2 Astra",
      "GPT-6.2 Sol",
      "GPT-5.3 Codex",
    ]);
    expect(off.every((m) => m.quota === "codex" && m.remainingPct === 0)).toBe(true);
  });

  it("shows the Codex models as available while Codex is on", () => {
    const on = ladderInventory(ALL_ON).filter((m) => m.leg === "codex");
    expect(on).toHaveLength(4);
    expect(on.every((m) => m.remainingPct === 100)).toBe(true);
  });

  it("ranks a Codex model with the dedicated CLI legs", () => {
    expect(legPriority({ id: "codex:gpt-5.3-codex", leg: "codex" })).toBe(3);
  });
});
