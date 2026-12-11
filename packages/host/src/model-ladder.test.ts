import { describe, expect, it } from "vitest";
import { fallbackOrder, ladderInventory, pickDownLadder } from "./model-ladder.js";
import { aaScoreOf, type AaScores } from "./aa-order.js";
import { canonicalModelKey } from "./benchmark-ladder.js";

// The quota the live status showed: Cursor 24% left, Antigravity Gemini 99.9%, Claude and GPT 59.8%.
const LIVE_QUOTA = {
  cursorLeft: 24,
  groups: { "ag-gemini": 99.87, "ag-claudegpt": 59.8 },
  claudeOn: true,
  antiOn: true,
  grokOn: true,
  poolOn: false,
};

// AA coding ladder for the live quota: Fable first, then Antigravity's Claude Opus 5.5 High.
const AA_CODING: AaScores = {
  [canonicalModelKey("Claude Fable 5.2")]: 60,
  [canonicalModelKey("Antigravity · Claude Opus 5.5 High")]: 57,
};

describe("max fallback order", () => {
  it("tries Fable first, then Antigravity's Claude Opus 5.5 High, by AA score", () => {
    const ids = fallbackOrder("expensive", LIVE_QUOTA, AA_CODING).map((m) => m.id);
    expect(ids.slice(0, 2)).toEqual(["claude:fable-5.2", "ag:claude-opus-5.5:high"]);
  });

  it("orders by AA score, not by the static score column", () => {
    // Give Opus the higher AA score: it must now lead, whatever its static score says.
    const flipped: AaScores = {
      [canonicalModelKey("Claude Fable 5.2")]: 40,
      [canonicalModelKey("Antigravity · Claude Opus 5.5 High")]: 90,
    };
    const ids = fallbackOrder("expensive", LIVE_QUOTA, flipped).map((m) => m.id);
    expect(ids[0]).toBe("ag:claude-opus-5.5:high");
  });
});

// Every live-quota model gets a distinct AA score, so each band has one right order.
const AA_ALL: AaScores = Object.fromEntries(
  ladderInventory(LIVE_QUOTA).map((m, i) => [canonicalModelKey(m.label), 100 - i]),
);

const LEVELS = ["expensive", "balanced", "balanced", "savings"] as const;
const rank = (level: string) => LEVELS.indexOf(level as (typeof LEVELS)[number]);
const quotas: [string, typeof LIVE_QUOTA][] = [
  ["live", LIVE_QUOTA],
  [
    "everything funded",
    { ...LIVE_QUOTA, cursorLeft: 100, groups: { "ag-gemini": 100, "ag-claudegpt": 100 } },
  ],
  ["Antigravity Claude drained", { ...LIVE_QUOTA, groups: { "ag-gemini": 80, "ag-claudegpt": 0 } }],
  ["Cursor drained", { ...LIVE_QUOTA, cursorLeft: 0 }],
  ["Claude Code off", { ...LIVE_QUOTA, claudeOn: false }],
  ["only Cursor", { ...LIVE_QUOTA, claudeOn: false, antiOn: false, grokOn: false }],
];

describe("fallback chain", () => {
  for (const [name, quota] of quotas) {
    for (const level of LEVELS) {
      const chain = fallbackOrder(level, quota, AA_ALL);

      it(`skips every drained model (${name}, ${level})`, () => {
        expect(chain.every((m) => m.remainingPct > 0)).toBe(true);
        const drainedIds = ladderInventory(quota)
          .filter((m) => m.remainingPct <= 0)
          .map((m) => m.id);
        expect(chain.filter((m) => drainedIds.includes(m.id))).toEqual([]);
      });

      it(`lists each model once (${name}, ${level})`, () => {
        const ids = chain.map((m) => m.id);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it(`descends by score inside the band, then each cheaper band (${name}, ${level})`, () => {
        const start = rank(level);
        const exact = chain.filter((m) => rank(m.level) === start);
        const cheaper = chain.filter((m) => rank(m.level) > start);
        const richer = chain.filter((m) => rank(m.level) < start);
        const scores = (list: typeof chain) => list.map((m) => aaScoreOf(m, AA_ALL) ?? -1);
        const desc = (xs: number[]) => xs.every((x, i) => i === 0 || xs[i - 1]! >= x);
        expect(desc(scores(exact))).toBe(true);
        expect(desc(scores(cheaper))).toBe(true);
        // Bands never interleave: exact first, then cheaper, then richer.
        expect(chain).toEqual([...exact, ...cheaper, ...richer]);
        // A richer model is a last resort, so it climbs from the cheapest up.
        expect(scores(richer).every((x, i, xs) => i === 0 || xs[i - 1]! <= x)).toBe(true);
      });
    }
  }

  it("picks the first funded model and never a drained one when something is funded", () => {
    const picked = pickDownLadder("expensive", { ...LIVE_QUOTA, claudeOn: false });
    expect(picked.remainingPct).toBeGreaterThan(0);
    // AA scores Gemini 4 Neon (54.0) above Opus 5.5 High (53.2), so Neon is the top funded Max-band model.
    expect(picked.id).toBe("ag:gemini-4-neon");
  });
});

describe("efficiency fallback", () => {
  it("leaves out a model that a cheaper model beats on AA, so no tokens go to it", () => {
    const ids = fallbackOrder("expensive", LIVE_QUOTA).map((m) => m.id);
    // Gemini 4 Neon scores higher than Opus 5.5 High on AA and costs less per million output tokens ($15 vs $20).
    expect(ids).toContain("ag:gemini-4-neon");
    expect(ids).not.toContain("ag:claude-opus-5.5:high");
  });

  it("keeps the model that no cheaper model beats", () => {
    // Fable 5.2 has the top AA score in the Max band, so nothing beats it on score and price.
    const ids = fallbackOrder("expensive", LIVE_QUOTA).map((m) => m.id);
    expect(ids).toContain("claude:fable-5.2");
  });
});
