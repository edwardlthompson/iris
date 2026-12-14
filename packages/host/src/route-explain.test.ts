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
  it("names the Stage 1 reason, the rung limit, the suggested rung, and the picked rung", () => {
    const lines = explainRungs(base);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(base.baseNote);
    expect(lines[1]).toContain("Rung limit: rung 4 of 4 (Dear model, $9.00/M)");
    expect(lines[2]).toContain(
      "Suggested rung: rung 3 of 6 (Mid model, AA terminal_bench 61%, $4.00/M), from difficulty 3",
    );
    expect(lines[3]).toContain("Picked rung: rung 2 of 4 funded (Mid model");
  });

  it("says a held suggested rung was skipped for funding, and picks the nearest funded rung", () => {
    const lines = explainRungs({
      ...base,
      ideal: { ...base.ideal!, funded: false, heldMinutes: 42 },
    });
    expect(lines[2]).toContain("held for 42 more min, so not funded now");
    expect(lines[3]).toContain("the suggested rung is not funded (held)");
    expect(lines[3]).toContain("nearest funded rung");
  });

  it("says the limit capped the suggested rung when the suggestion is above it", () => {
    const lines = explainRungs({
      ...base,
      named: "savings",
      cap: 0,
      limit: { label: "Cheap model", price: 0.5 },
      picked: { label: "Cheap model", score: 40, price: 0.5, leg: "pool", index: 0 },
      suggestedFundedIndex: 2,
    });
    expect(lines[1]).toContain("Savings caps at $1.50/M.");
    expect(lines[3]).toContain("the limit caps it");
  });

  it("names the funded CLI when the same model is picked on its own leg", () => {
    const lines = explainRungs({
      ...base,
      pickLeg: "claude",
      picked: { ...base.picked, leg: "pool" },
    });
    expect(lines[3]).toContain("the same model is funded on its own claude CLI");
  });

  it("says Auto has no price cap and tells when no suggestion exists", () => {
    const lines = explainRungs({ ...base, ideal: null });
    expect(lines[1]).toContain("Auto has no price cap.");
    expect(lines[2]).toBe(
      "Suggested rung: none. The AA ladder has no priced model for terminal_bench.",
    );
  });
});
