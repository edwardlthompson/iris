import { describe, expect, it } from "vitest";
import { estimateLadderSavings } from "./savings.js";

describe("estimateLadderSavings", () => {
  it("computes savings against Max pricing across ladder tiers", () => {
    const out = estimateLadderSavings([
      { inputTokens: 100_000, outputTokens: 20_000, tier: "savings" },
      { inputTokens: 100_000, outputTokens: 20_000, tier: "balanced" },
    ]);
    expect(out.turns).toBe(2);
    expect(out.maxUsd).toBeGreaterThan(out.ladderUsd);
    expect(out.savedUsd).toBeGreaterThan(0);
    expect(out.savedPct).toBeGreaterThan(50);
  });

  it("handles empty samples cleanly", () => {
    expect(estimateLadderSavings([])).toEqual({
      turns: 0,
      maxUsd: 0,
      ladderUsd: 0,
      savedUsd: 0,
      savedPct: 0,
    });
  });
});
