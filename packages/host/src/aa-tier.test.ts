import { describe, expect, it } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { AA_CODING_MODELS } from "./aa-prices.js";
import { aaPriceOf, bandForOutputPrice, tierForModel } from "./aa-tier.js";

describe("bandForOutputPrice", () => {
  it("bands by AA output price, with the same floors as the settings chart", () => {
    expect(bandForOutputPrice(5)).toBe("max");
    expect(bandForOutputPrice(4.99)).toBe("performance");
    expect(bandForOutputPrice(3.5)).toBe("performance");
    expect(bandForOutputPrice(3.49)).toBe("balanced");
    expect(bandForOutputPrice(1.5)).toBe("balanced");
    expect(bandForOutputPrice(1.49)).toBe("savings");
    expect(bandForOutputPrice(0)).toBe("savings");
  });
});

describe("AA price table", () => {
  it("uses the same keys as canonicalModelKey, so an AA name finds its own price", () => {
    for (const name of ["Anthropic: Claude Sonnet 5.5", "OpenAI: GPT-6.2 Astra", "Z.ai: GLM 5"]) {
      expect(AA_CODING_MODELS[canonicalModelKey(name)]).toBeDefined();
    }
  });

  it("holds the price the snapshot gives for Claude Sonnet 5.5", () => {
    expect(aaPriceOf({ id: "claude:sonnet-5.5", label: "Claude Sonnet 5.5" })).toBe(10);
  });
});

describe("tierForModel", () => {
  it("tiers a priced model by its AA price, not by CursorBench", () => {
    // Sonnet 5.5 is priced $10/M on AA, so it sits in the top band; the old CursorBench level said balanced.
    expect(tierForModel({ id: "claude:sonnet-5.5", label: "Claude Sonnet 5.5" })).toBe("max");
  });

  it("drops an effort suffix before it looks up the price", () => {
    expect(
      tierForModel({ id: "ag:opus-5.5-high", label: "Antigravity · Claude Opus 5.5 High" }),
    ).toBe("max");
  });

  it("tiers an unpriced model by its effort word", () => {
    const mystery = (effort: string) => ({
      id: `pool:venice/mystery:${effort}`,
      label: `Venice · Mystery · ${effort}`,
    });
    expect(tierForModel(mystery("low"))).toBe("savings");
    expect(tierForModel(mystery("medium"))).toBe("balanced");
    expect(tierForModel(mystery("high"))).toBe("performance");
    expect(tierForModel(mystery("xhigh"))).toBe("max");
  });

  it("prices Grok 4.7 by its AA price, which is the same for every effort", () => {
    // AA lists Grok 4.7 at $6/M, so each effort row is in the top band; the effort picks among them (model-ladder).
    expect(tierForModel({ id: "grok-4.7:low", label: "Grok 4.7 · low" })).toBe("max");
    expect(tierForModel({ id: "grok-4.7:xhigh", label: "Grok 4.7 · xhigh" })).toBe("max");
  });

  it("tiers an unpriced model with no effort word by its name", () => {
    expect(tierForModel({ id: "pool:venice/mystery-flash", label: "Venice · Mystery Flash" })).toBe(
      "savings",
    );
    expect(tierForModel({ id: "pool:venice/mystery-opus", label: "Venice · Mystery Opus" })).toBe(
      "performance",
    );
    expect(tierForModel({ id: "pool:venice/mystery", label: "Venice · Mystery" })).toBe("balanced");
  });

  it("never reads a CursorBench value: an unpriced model has no price", () => {
    expect(aaPriceOf({ id: "pool:venice/mystery", label: "Venice · Mystery" })).toBeUndefined();
  });
});
