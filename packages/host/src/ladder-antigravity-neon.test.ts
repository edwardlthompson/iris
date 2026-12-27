import { describe, expect, it } from "vitest";
import { aaPriceOf, aaStaticScoreOf } from "./aa-tier.js";
import { legPriority } from "./model-ladder.js";

// Antigravity's Gemini 4 Neon and Venice's Gemini 4 Neon are the same model: the routing ladder must price and score both,
// or the subscription copy drops off the chart before its quota is even read.
describe("Gemini 4 Neon on Antigravity is ranked like the same model on Venice", () => {
  const antigravity = { id: "ag:gemini-4-neon", label: "Antigravity · Gemini 4 Neon" };
  const venice = { id: "venice/gemini-4-neon", label: "Venice · Gemini 4 Neon" };

  it("has an AA output price, so it can sit on a routing rung", () => {
    expect(aaPriceOf(antigravity)).toBeDefined();
    expect(aaPriceOf(venice)).toBeDefined();
  });

  it("has the same AA score on both routes", () => {
    expect(aaStaticScoreOf(antigravity)).toBe(aaStaticScoreOf(venice));
  });

  it("the Antigravity copy wins a tie: its subscription outranks a pool route", () => {
    expect(legPriority({ id: antigravity.id, leg: "antigravity" })).toBeGreaterThan(
      legPriority({ id: venice.id, leg: "pool" }),
    );
  });
});
