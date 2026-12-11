import { describe, expect, it } from "vitest";
import { manualModels } from "../www/model-picker.js";

const rows = [
  { id: "low", label: "Low", level: "savings", score: 40, remainingPct: 80 },
  { id: "dry", label: "Dry", level: "expensive", score: 99, remainingPct: 0 },
  { id: "held", label: "Held", level: "expensive", score: 90, remainingPct: 10, heldMinutes: 15 },
  { id: "top", label: "Top", level: "expensive", score: 88, remainingPct: 20 },
  { id: "mid", label: "Mid", level: "balanced", score: 70, remainingPct: 50 },
];

describe("manual model list", () => {
  it("keeps models with tokens, best benchmark first", () => {
    expect(manualModels(rows).map((m) => m.id)).toEqual(["top", "mid", "low"]);
  });

  it("hides models in a performance tier that is switched off", () => {
    expect(manualModels(rows, ["expensive", "savings"]).map((m) => m.id)).toEqual(["mid"]);
  });

  it("keeps a fallback list that has no quota figures", () => {
    const fallback = [
      { id: "b", label: "B" },
      { id: "a", label: "A" },
    ];
    expect(manualModels(fallback).map((m) => m.id)).toEqual(["a", "b"]);
  });
});
