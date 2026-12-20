import { describe, expect, it } from "vitest";
import { fallbackOrder, ladderInventory } from "./model-ladder.js";
import { canonicalModelKey, type AaCategoryLadders } from "./benchmark-ladder.js";
import { routePrompt, type QuotaInput } from "./route-prompt.js";
import type { Tier } from "./tier-shift.js";

const FULL_QUOTA: QuotaInput = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};
const TRIVIAL_PROMPT = "Reply with exactly one word: pong. Do not use any tools.";

describe("routePrompt", () => {
  it("pins Manual model without Stage1", () => {
    const r = routePrompt({
      text: "refactor the entire auth subsystem across packages",
      preset: "manual",
      model: "grok-4.7:low",
    });
    expect(r.mode).toBe("manual");
    expect(r.stage1).toBeNull();
    expect(r.pick.effort).toBe("low");
  });

  it("uses Stage1 then caps to Savings ceiling", () => {
    const r = routePrompt({
      text: "refactor the entire authentication architecture and migrate all packages",
      preset: "savings",
    });
    expect(r.mode).toBe("auto");
    expect(r.preset).toBe("savings");
    // Claude Haiku 5.5's AA coding score (the static table; CursorBench's 48.4 is no longer used).
    expect(r.pick.score).toBeCloseTo(33.9, 1);
  });

  it("uses an Antigravity model before Grok when that group has quota", () => {
    const r = routePrompt({
      text: "fix the typo in the readme title",
      preset: "expensive",
      quota: {
        cursorLeft: 40,
        groups: { "ag-claudegpt": 80, "ag-gemini": 70 },
        claudeOn: false,
        antiOn: true,
      },
    });
    // Gemini 4 Neon (AA 54.0) ranks above Opus 5.5 High (AA 53.2). Both are Antigravity, so the group rule holds.
    expect(r.pick.leg).toBe("antigravity");
    expect(r.pick.id).toBe("ag:gemini-4-neon");
  });

  it("uses Grok when Claude is not signed in", () => {
    const r = routePrompt({
      text: "fix the typo in the readme title",
      preset: "expensive",
      quota: { cursorLeft: 40, groups: {}, claudeOn: false, antiOn: false },
    });
    expect(r.pick.leg).toBe("cursor");
    expect(r.pick.id).toBe("grok-4.7:xhigh");
  });

  it("drops to the next leg when Cursor quota is gone", () => {
    const r = routePrompt({
      text: "fix the typo in the readme title",
      preset: "expensive",
      quota: { cursorLeft: 0, groups: { "ag-argon": 40 }, claudeOn: true, antiOn: true },
    });
    expect(r.pick.leg).toBe("claude");
    expect(r.pick.id).toBe("claude:fable-5.2");
  });

  it("lets Auto follow Stage1 up to the max ceiling", () => {
    const easy = routePrompt({ text: "fix the typo in the readme title", preset: "auto" });
    const hard = routePrompt({
      text: "architect a full rewrite of the multi-agent routing system with complex migrations",
      preset: "auto",
    });
    expect(easy.mode).toBe("auto");
    expect(easy.stage1).not.toBeNull();
    expect(["savings", "balanced", "balanced", "expensive"]).toContain(hard.preset);
  });

  it("maps Max ceiling with hard prompt toward xhigh when Stage1 escalates", () => {
    const r = routePrompt({
      text: "architect a full rewrite of the multi-agent routing system with complex migrations",
      preset: "expensive",
    });
    expect(r.mode).toBe("auto");
    expect(["balanced", "expensive", "balanced"]).toContain(r.preset);
    expect(r.pick.id).toMatch(/sonnet|opus|fable/i);
  });

  it("supports Antigravity Claude Opus 5.5 and Sonnet 5.5 manual selection", () => {
    const r = routePrompt({
      text: "implement feature",
      preset: "manual",
      model: "ag:claude-opus-5.5",
      quota: { cursorLeft: 40, groups: { "ag-claudegpt": 100 }, claudeOn: false, antiOn: true },
    });
    expect(r.pick.leg).toBe("antigravity");
    expect(r.pick.pickerLabel).toBe("Claude Opus 5.5");
  });

  it("picks the frontier model with tokens left, then the next model down", () => {
    const emptyFrontier = routePrompt({
      text: "architect a full rewrite of the multi-agent routing system with complex migrations",
      preset: "expensive",
      quota: {
        cursorLeft: 0,
        groups: {},
        claudeOn: false,
        antiOn: false,
        poolOn: true,
        poolLeft: 40,
        poolModel: "venice/claude-haiku-5-5",
        poolModels: ["venice/claude-haiku-5-5"],
      },
    });
    expect(emptyFrontier.pick.id).toBe("pool:venice/claude-haiku-5-5");
  });

  it("keeps the Sonnet that still has tokens, whichever program serves it", () => {
    const r = routePrompt({
      text: "Add the repo name to each row in the history sheet",
      preset: "balanced",
      quota: {
        cursorLeft: 0,
        groups: { "ag-claudegpt": 0 },
        claudeOn: false,
        antiOn: true,
        poolOn: true,
        poolLeft: 70,
        poolModel: "venice/claude-sonnet-5-5",
        poolModels: ["venice/claude-sonnet-5-5"],
      },
    });
    expect(r.pick.id).toBe("pool:venice/claude-sonnet-5-5");
  });

  it("keeps a typo on a savings model in Auto", () => {
    const r = routePrompt({
      text: "fix the typo in the readme title",
      preset: "auto",
      quota: {
        cursorLeft: 100,
        groups: { "ag-claudegpt": 100 },
        claudeOn: true,
        antiOn: true,
        poolOn: true,
        poolLeft: 100,
        poolModels: [
          "venice/claude-haiku-5-5",
          "venice/claude-sonnet-5-5",
          "venice/claude-fable-5-2",
        ],
      },
    });
    expect(r.preset).toBe("savings");
    expect(r.pick.level).toBe("savings");
  });

  it("sends a balanced Auto prompt to a funded balanced-band model, not to a Expensive-band Sonnet", () => {
    const r = routePrompt({
      text: "Add the repo name to each row in the history sheet",
      preset: "auto",
      // A 500-line change is balanced work: Stage 1 reads it and ramps up from Savings.
      repo: { files: ["src/history.ts"], diffLines: 500, diffFileCount: 3 },
      quota: {
        cursorLeft: 40,
        groups: { "ag-claudegpt": 80 },
        claudeOn: true,
        antiOn: true,
        poolOn: true,
        poolLeft: 100,
        poolModel: "venice/claude-sonnet-5-5",
        poolModels: [
          "venice/claude-haiku-5-5",
          "venice/claude-sonnet-5-5",
          "venice/claude-opus-5-5",
        ],
      },
    });
    // AA prices Sonnet 5.5 at $10/M, the Expensive band, so it is not a balanced pick.
    expect(r.pick.level).toBe("balanced");
    expect(r.pick.id).not.toMatch(/sonnet/i);
  });

  it("supports Venice frontier models in manual pool routing", () => {
    const r = routePrompt({
      text: "audit code",
      preset: "manual",
      model: "pool:venice/claude-opus-5-5",
      quota: {
        cursorLeft: 40,
        groups: {},
        claudeOn: false,
        antiOn: false,
        poolOn: true,
        poolLeft: 100,
        poolModel: "venice/gemini-3-8-flash",
        poolModels: ["venice/gemini-3-8-flash", "venice/claude-opus-5-5"],
      },
    });
    expect(r.pick.leg).toBe("pool");
    expect(r.pick.id).toBe("pool:venice/claude-opus-5-5");
  });

  it("keeps the Max tier when Max is picked, even for a trivial prompt", () => {
    const r = routePrompt({ text: TRIVIAL_PROMPT, preset: "expensive", quota: FULL_QUOTA });
    expect(r.pick.id).toBe("claude:fable-5.2");
    expect(r.preset).toBe("expensive");
  });

  it("falls back to Antigravity Opus 5.5 High after Fable when Max is picked", () => {
    const r = routePrompt({ text: TRIVIAL_PROMPT, preset: "expensive", quota: FULL_QUOTA });
    const fallbacks = fallbackOrder(r.preset ?? "expensive", FULL_QUOTA).filter(
      (m) => m.id !== r.pick.id,
    );
    // After Fable, AA's next best Expensive-band model is Gemini 4 Neon (54.0), ahead of Opus 5.5 High (53.2).
    expect(fallbacks[0]?.id).toBe("ag:gemini-4-neon");
  });

  it("runs a Max prompt on Antigravity when Claude is not signed in and Cursor is out", () => {
    const r = routePrompt({
      text: TRIVIAL_PROMPT,
      preset: "expensive",
      quota: {
        cursorLeft: 0,
        groups: { "ag-claudegpt": 100 },
        claudeOn: false,
        antiOn: true,
        grokOn: true,
      },
    });
    expect(r.pick.leg).toBe("antigravity");
    expect(r.pick.remainingPct).toBeGreaterThan(0);
  });

  it("runs a savings prompt on Antigravity when Cursor is out", () => {
    const r = routePrompt({
      text: TRIVIAL_PROMPT,
      preset: "savings",
      quota: {
        cursorLeft: 0,
        groups: { "ag-claudegpt": 80 },
        claudeOn: false,
        antiOn: true,
        grokOn: false,
      },
    });
    expect(r.pick.leg).toBe("antigravity");
  });

  it("says when no model it could run has quota left", () => {
    const r = routePrompt({
      text: TRIVIAL_PROMPT,
      preset: "savings",
      quota: {
        cursorLeft: 0,
        groups: { "ag-claudegpt": 0, "ag-gemini": 0 },
        claudeOn: false,
        antiOn: true,
        grokOn: false,
      },
    });
    expect(r.nothingFunded).toBe(true);
  });

  it("does not flag a route that has a model with quota left", () => {
    expect(
      routePrompt({ text: TRIVIAL_PROMPT, preset: "savings", quota: FULL_QUOTA }).nothingFunded,
    ).toBe(false);
  });
  it("sends a savings turn to Claude Haiku when Antigravity Claude is out", () => {
    const r = routePrompt({
      text: TRIVIAL_PROMPT,
      preset: "savings",
      quota: {
        cursorLeft: 24,
        groups: { "ag-claudegpt": 0, "ag-gemini": 66 },
        claudeOn: true,
        antiOn: true,
        grokOn: true,
      },
    });
    expect(r.pick.leg).toBe("claude");
    expect(r.pick.id).toBe("claude:haiku-5.5");
  });

  it("prefers native CLI over Venice pool for the same model even when pool has higher % left", () => {
    const aaLadders = {
      aa_coding_agent: { "claude sonnet 5 5": 64 },
    };
    // Claude Code native CLI beats Antigravity and Venice Pool
    const r1 = routePrompt({
      text: "Refactor the sidebar component",
      // Sonnet 5.5 is in the Expensive band by AA price, so the Expensive preset is the one that reaches it.
      preset: "expensive",
      aaLadders,
      quota: {
        cursorLeft: 0,
        groups: { "ag-claudegpt": 20 },
        claudeOn: true,
        antiOn: true,
        poolOn: true,
        poolLeft: 100,
        poolModels: ["venice/claude-sonnet-5-5"],
      },
    });
    expect(r1.pick.leg).toBe("claude");
    expect(r1.pick.id).toBe("claude:sonnet-5.5");

    // Once Claude Code is out, Antigravity native CLI still beats Venice Pool (even at 20% vs 100%)
    const r2 = routePrompt({
      text: "Refactor the sidebar component",
      preset: "expensive",
      aaLadders,
      quota: {
        cursorLeft: 0,
        groups: { "ag-claudegpt": 20 },
        claudeOn: false,
        antiOn: true,
        poolOn: true,
        poolLeft: 100,
        poolModels: ["venice/claude-sonnet-5-5"],
      },
    });
    expect(r2.pick.leg).toBe("antigravity");
    expect(r2.pick.id).toBe("ag:claude-sonnet-5.5");

    // Once all native CLIs are exhausted, falls back to Venice Pool
    const r3 = routePrompt({
      text: "Refactor the sidebar component",
      preset: "expensive",
      aaLadders,
      quota: {
        cursorLeft: 0,
        groups: { "ag-claudegpt": 0 },
        claudeOn: false,
        antiOn: true,
        poolOn: true,
        poolLeft: 100,
        poolModels: ["venice/claude-sonnet-5-5"],
      },
    });
    expect(r3.pick.leg).toBe("pool");
    expect(r3.pick.id).toBe("pool:venice/claude-sonnet-5-5");
  });

  it("routes immediately to Venice pool when the chosen model has no dedicated CLI", () => {
    const r = routePrompt({
      text: "Optimize the graph traversal algorithm",
      preset: "auto",
      triage: { category: "aa_frontiercode", tier: "balanced" },
      aaLadders: {
        aa_frontiercode: {
          "deepseek v4 pro": 78,
          "claude opus 5 5": 70,
        },
      },
      quota: {
        cursorLeft: 100,
        groups: { "ag-claudegpt": 100, "ag-gemini": 100 },
        claudeOn: false,
        antiOn: false,
        poolOn: true,
        poolLeft: 100,
        poolModels: ["venice/deepseek-v4-pro"],
      },
    });
    expect(r.pick.leg).toBe("pool");
    expect(r.pick.id).toBe("pool:venice/deepseek-v4-pro");
  });
});

describe("routePrompt Stage 1 default and repo signals", () => {
  it("starts on Savings when Stage 1 cannot tell how hard the prompt is", () => {
    const r = routePrompt({ text: "hello there", preset: "auto", quota: FULL_QUOTA });
    expect(r.stage1?.kind).toBe("unsure");
    expect(r.preset).toBe("savings");
  });

  it("keeps a small pending change on Savings", () => {
    const r = routePrompt({
      text: "tidy this up",
      preset: "auto",
      quota: FULL_QUOTA,
      repo: { files: ["notes.md"], diffLines: 3, diffFileCount: 1 },
    });
    expect(r.preset).toBe("savings");
  });

  it("escalates from Savings when Stage 1 reads a large pending change", () => {
    const r = routePrompt({
      text: "tidy this up",
      preset: "auto",
      quota: FULL_QUOTA,
      repo: { files: ["src/big.ts"], diffLines: 900, diffFileCount: 12 },
    });
    expect(r.preset).toBe("balanced");
  });

  it("orders the pick by AA score, not by the static score column", () => {
    const inv = ladderInventory({ ...FULL_QUOTA, groups: {} });
    const keyOf = (m: { label: string }) => canonicalModelKey(m.label);
    const target = inv.find(
      (m) =>
        m.level === "savings" &&
        m.leg !== "pool" &&
        m.remainingPct > 0 &&
        inv.filter((o) => keyOf(o) === keyOf(m)).length === 1,
    )!;
    const aaLadders = { aa_coding_agent: { [keyOf(target)]: 99 } };
    const r = routePrompt({
      text: "reply with pong",
      preset: "savings",
      quota: FULL_QUOTA,
      aaLadders,
    });
    expect(r.pick.id).toBe(target.id);
  });
});

// Rungs for the rung-based route: only these four have an AA score here. Haiku $0.50, Sonnet $10, Neon $15, Fable $40.
const RUNG_LADDERS: Partial<AaCategoryLadders> = {
  aa_coding_agent: {
    [canonicalModelKey("Claude Haiku 5.5")]: 33.9,
    [canonicalModelKey("Claude Sonnet 5.5")]: 52.8,
    [canonicalModelKey("Gemini 4 Neon")]: 54,
    [canonicalModelKey("Claude Fable 5.2")]: 54.2,
  },
};

describe("routePrompt on the rung ladder", () => {
  const difficulty = (
    d: number,
    extra: { deepest?: boolean; preset?: string; disabledTiers?: Tier[] } = {},
  ) =>
    routePrompt({
      text: "Fix the failing test in the parser module",
      preset: extra.preset ?? "auto",
      aaLadders: RUNG_LADDERS,
      quota: FULL_QUOTA,
      triage: { category: "aa_coding_agent", difficulty: d, deepest: extra.deepest ?? false },
      ...(extra.disabledTiers ? { disabledTiers: extra.disabledTiers } : {}),
    });

  it("difficulty 1 picks the cheapest rung", () => {
    expect(difficulty(1).pick.id).toBe("claude:haiku-5.5");
  });

  it("difficulty 3 picks the Balanced-to-Expensive middle rung, Sonnet", () => {
    expect(difficulty(3).pick.id).toBe("claude:sonnet-5.5");
  });

  it("difficulty 5 stops at the difficulty-4 rung unless the prompt is deepest", () => {
    expect(difficulty(5).pick.id).toBe("ag:gemini-4-neon");
    expect(difficulty(5, { deepest: true }).pick.id).toBe("claude:fable-5.2");
  });

  it("a Savings preset clips the rung under $1.50", () => {
    expect(difficulty(5, { preset: "savings" }).pick.id).toBe("claude:haiku-5.5");
  });

  it("a Balanced preset clips the rung under $5", () => {
    expect(difficulty(5, { preset: "balanced" }).pick.id).toBe("claude:haiku-5.5");
  });

  it("a switched-off tier leaves its rungs out of the ladder", () => {
    const r = difficulty(5, { disabledTiers: ["expensive"] });
    expect(r.pick.id).toBe("claude:haiku-5.5");
    expect(r.rungs?.map((x) => x.label)).toEqual(["Claude Haiku 5.5"]);
  });

  it("exposes the rungs and the index it picked", () => {
    const r = difficulty(3);
    expect(r.rungs?.map((x) => x.label)).toEqual([
      "Claude Haiku 5.5",
      "Claude Sonnet 5.5",
      "Antigravity · Gemini 4 Neon",
      "Claude Fable 5.2",
    ]);
    expect(r.rungIndex).toBe(1);
  });

  it("keeps the old tier route when there is no AA ladder", () => {
    const r = routePrompt({
      text: "Fix the failing test",
      preset: "auto",
      quota: FULL_QUOTA,
      triage: { difficulty: 3, tier: "balanced" },
    });
    expect(r.rungs).toBeUndefined();
  });
});
