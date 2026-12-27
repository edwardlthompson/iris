import { describe, expect, it } from "vitest";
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
  poolModels: [
    "venice/gemini-2.5-flash-lite",
    "venice/qwen-3-6-plus",
    "venice/deepseek-v3.2",
  ],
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
});
