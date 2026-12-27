import { describe, expect, it } from "vitest";
import { clearCreditHolds, creditHolds, holdUntil } from "./credit-memory.js";
import { routeNote, sourceRouteReason } from "./route-note.js";
import { routePrompt, type QuotaInput } from "./route-prompt.js";
import { sourceOf } from "./route-source.js";

const QUOTA: QuotaInput = {
  cursorLeft: 100,
  groups: { "ag-gemini": 100, "ag-claudegpt": 100 },
  claudeOn: true,
  antiOn: true,
  grokOn: false,
  poolOn: true,
  poolLeft: 100,
  poolModels: ["venice/gemini-2.5-flash-lite", "venice/qwen-3-6-plus", "venice/deepseek-v3.2"],
};

const AA = {
  aa_coding_agent: {
    "gemini 2 5 flash lite": 32,
    "qwen 3 6 plus": 58,
    "claude haiku 5 5": 55,
    "claude sonnet 5 5": 70,
    "deepseek v3 2": 48,
  },
};

describe("routePrompt source order (S90-03)", () => {
  it("picks Gemini under the Savings ceiling first when vendor:google leads Savings+Free, and not when reversed", () => {
    const ownerOrder = ["vendor:google", "leg:claude", "pool", "leg:ollama"];
    const first = routePrompt({
      text: "Fix a typo in README.md",
      preset: "savings",
      disabledTiers: ["balanced", "expensive"],
      sourceOrder: ownerOrder,
      quota: QUOTA,
      aaLadders: AA,
    });
    expect(sourceOf(first.pick)).toBe("vendor:google");
    expect(first.pick.level === "savings" || first.pick.level === "free").toBe(true);

    const reversed = routePrompt({
      text: "Fix a typo in README.md",
      preset: "savings",
      disabledTiers: ["balanced", "expensive"],
      sourceOrder: ["leg:claude", "pool", "vendor:google", "leg:ollama"],
      quota: QUOTA,
      aaLadders: AA,
    });
    expect(sourceOf(reversed.pick)).not.toBe("vendor:google");
  });

  it("still enforces the tier ceiling even when a preferred source has a costlier model", () => {
    const res = routePrompt({
      text: "Refactor the parser architecture thoroughly",
      preset: "savings",
      disabledTiers: ["balanced", "expensive"],
      sourceOrder: ["leg:claude", "vendor:google", "pool", "leg:ollama"],
      quota: QUOTA,
      aaLadders: AA,
    });
    expect(["free", "savings"]).toContain(res.pick.level);
  });

  it("skips an exhausted first source, continues to the next source, and notes why (S90-04)", () => {
    const res = routePrompt({
      text: "Fix a typo in README.md",
      preset: "savings",
      disabledTiers: ["balanced", "expensive"],
      sourceOrder: ["vendor:google", "leg:claude", "pool", "leg:ollama"],
      quota: {
        ...QUOTA,
        creditsOut: { "pool:venice/gemini-2.5-flash-lite": 30 },
      },
      aaLadders: AA,
    });
    expect(res.nothingFunded).toBe(false);
    expect(sourceOf(res.pick)).toBe("leg:claude");
    expect(res.skippedSources).toEqual(["vendor:google"]);
    expect(res.note).toContain("vendor:google exhausted, next leg:claude");
  });

  it("falls down on token exhaustion or time hold and immediately recovers once quota/time returns (S91-04)", () => {
    const order = ["vendor:google", "leg:claude", "pool", "leg:ollama"];
    const baseNow = 1_700_000_000_000;
    clearCreditHolds();
    try {
      // 1. Time hold puts vendor:google on cooldown -> falls down to leg:claude.
      holdUntil("pool:venice/gemini-2.5-flash-lite", baseNow + 60_000, "quota reset in 1m");
      const held = routePrompt({
        text: "Fix a typo in README.md",
        preset: "savings",
        disabledTiers: ["balanced", "expensive"],
        sourceOrder: order,
        quota: { ...QUOTA, creditsOut: creditHolds(baseNow) },
        aaLadders: AA,
      });
      expect(sourceOf(held.pick)).toBe("leg:claude");
      expect(held.skippedSources).toEqual(["vendor:google"]);
      expect(held.note).toContain("vendor:google exhausted, next leg:claude");

      // 2. Once time passes hold.until, creditHolds drops the hold -> top source recovers immediately.
      const recovered = routePrompt({
        text: "Fix a typo in README.md",
        preset: "savings",
        disabledTiers: ["balanced", "expensive"],
        sourceOrder: order,
        quota: { ...QUOTA, creditsOut: creditHolds(baseNow + 60_001) },
        aaLadders: AA,
      });
      expect(sourceOf(recovered.pick)).toBe("vendor:google");
      expect(recovered.skippedSources).toBeUndefined();

      // 3. Report the chosen model's own label and AA score even when it sits off the Pareto frontier.
      expect(recovered.stageLines?.[0]).toContain(recovered.pick.label);
      expect(recovered.note).toContain("(32%)");
    } finally {
      clearCreditHolds();
    }
  });
});

describe("sourceRouteReason (S90-06)", () => {
  it("formats direct source, single fall-through, multiple fall-throughs, and all-exhausted reasons", () => {
    expect(sourceRouteReason({ pickedSource: "vendor:google" })).toBe("source vendor:google");
    expect(
      sourceRouteReason({ pickedSource: "leg:claude", skippedSources: ["vendor:google"] }),
    ).toBe("vendor:google exhausted, next leg:claude");
    expect(
      sourceRouteReason({
        pickedSource: "leg:ollama",
        skippedSources: ["vendor:google", "leg:claude"],
      }),
    ).toBe("vendor:google, leg:claude exhausted, next leg:ollama");
    expect(sourceRouteReason({ pickedSource: "leg:ollama", allExhausted: true })).toBe(
      "all sources exhausted",
    );
    expect(
      routeNote({
        mode: "auto",
        named: "savings",
        preset: "savings",
        stage1: null,
        pickLabel: "Gemini Lite",
      }),
    ).toContain("Savings preset");
  });
});
