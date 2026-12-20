import { describe, expect, it } from "vitest";
import { agCliAtLeast, agDialIndicators, agDialLabel } from "../www/ag-dial.js";

describe("Antigravity usage dials", () => {
  it("names the Claude and GPT group Claude/GPT, whatever its id", () => {
    expect(agDialLabel({ id: "agy-claude", name: "Antigravity · Claude/GPT" })).toBe("Claude/GPT");
    expect(agDialLabel({ id: "ag-claudegpt" })).toBe("Claude/GPT");
    expect(agDialLabel({ id: "ag-gpt" })).toBe("Claude/GPT");
  });

  it("names the Gemini group Gemini", () => {
    expect(agDialLabel({ id: "agy-gemini" })).toBe("Gemini");
    expect(agDialLabel({ id: "ag-gemini" })).toBe("Gemini");
  });

  it("gives no dial to a figure that is neither family", () => {
    expect(agDialLabel({ id: "agy-cli" })).toBeNull();
    expect(agDialLabel(null)).toBeNull();
  });
});

describe("Antigravity dial indicators (CLI 1.5.28+)", () => {
  const figure = {
    id: "agy-gemini",
    h5Left: 62.4,
    d7Left: 80,
    reset5h: "4h 41m",
    reset7d: "3d 9h",
  };

  it("shows quota and reset for a figure read from CLI 1.5.28 or newer", () => {
    expect(agDialIndicators({ ...figure, cliVersion: "1.5.28" })).toEqual([
      "Quota 5h: 62% left",
      "Quota week: 80% left",
      "5h resets in 4h 41m",
      "Week resets in 3d 9h",
    ]);
  });

  it("adds the context-window share of the last turn, from 1.5.28 only", () => {
    expect(agDialIndicators({ ...figure, cliVersion: "1.5.28", contextPct: 21 })).toEqual(
      expect.arrayContaining(["Context: 21% used (last turn)"]),
    );
    expect(agDialIndicators({ ...figure, cliVersion: "1.5.27", contextPct: 21 })).toEqual([]);
    expect(agDialIndicators({ ...figure, cliVersion: "1.5.28", contextPct: null })).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^Context/)]),
    );
  });

  it("shows nothing from an older CLI or when the version is not known", () => {
    expect(agDialIndicators({ ...figure, cliVersion: "1.5.27" })).toEqual([]);
    expect(agDialIndicators(figure)).toEqual([]);
  });

  it("leaves out a window with no figure and clamps out-of-range percentages", () => {
    const lines = agDialIndicators({
      id: "agy-claude",
      h5Left: null,
      d7Left: 140,
      cliVersion: "1.6.0",
    });
    expect(lines).toEqual(["Quota week: 100% left"]);
  });

  it("compares versions by their numbers, not as text", () => {
    expect(agCliAtLeast("1.10.0")).toBe(true);
    expect(agCliAtLeast("1.5.9")).toBe(false);
    expect(agCliAtLeast("Antigravity CLI 1.5.28 (build 4)")).toBe(true);
    expect(agCliAtLeast("")).toBe(false);
  });
});
