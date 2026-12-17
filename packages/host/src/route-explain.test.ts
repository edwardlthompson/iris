import { describe, expect, it } from "vitest";
import { explainRungs, type RungExplainInput } from "./route-prompt.js";

const base: RungExplainInput = {
  baseNote: "Auto: Stage 1 was unsure (opposing signs), so it uses Savings.",
  difficulty: 3,
  deepest: false,
  named: null,
  category: "terminal_bench",
  fundedCount: 4,
  cap: 3,
  limit: { label: "Dear model", price: 9 },
  picked: { label: "Mid model", score: 61, price: 4, leg: "pool", index: 1 },
  pickLeg: "pool",
  suggestedFundedIndex: 1,
  ideal: {
    label: "Mid model",
    score: 61,
    price: 4,
    index: 2,
    total: 6,
    funded: true,
    heldMinutes: null,
  },
};

describe("Stage 1 explanation lines", () => {
  it("returns one plain-English line with model, rung, price, tier, and reason", () => {
    const lines = explainRungs(base);
    expect(lines).toEqual([
      "Using Mid model (rung 2 of 4 · $4.00/M · Balanced) — best match for this task.",
    ]);
  });

  it("explains simply when the ideal model is paused or out of quota", () => {
    const lines = explainRungs({
      ...base,
      ideal: { ...base.ideal!, funded: false, heldMinutes: 42 },
    });
    expect(lines).toEqual([
      "Using Mid model (rung 2 of 4 · $4.00/M · Balanced) — Mid model is paused (42m), so using the best available option.",
    ]);
  });

  it("explains simply when capped by the preset limit", () => {
    const lines = explainRungs({
      ...base,
      named: "savings",
      cap: 0,
      limit: { label: "Cheap model", price: 0.5 },
      picked: { label: "Cheap model", score: 40, price: 0.5, leg: "pool", index: 0 },
      suggestedFundedIndex: 2,
    });
    expect(lines).toEqual([
      "Using Cheap model (rung 1 of 4 · $0.50/M · Savings) — kept within your Savings budget.",
    ]);
  });

  it("names the CLI plan when the model runs on its own leg", () => {
    const lines = explainRungs({
      ...base,
      pickLeg: "claude",
      picked: { ...base.picked, leg: "pool" },
    });
    expect(lines).toEqual([
      "Using Mid model (rung 2 of 4 · $4.00/M · Balanced) — using your claude plan.",
    ]);
  });

  it("still gives one clean line when no AA ideal suggestion exists", () => {
    const lines = explainRungs({ ...base, ideal: null });
    expect(lines).toEqual([
      "Using Mid model (rung 2 of 4 · $4.00/M · Balanced) — best match for this task.",
    ]);
  });
});
