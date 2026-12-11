import { describe, expect, it } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { AA_CODING_MODELS } from "./aa-prices.js";
import { aaPriceOf, bandForOutputPrice, tierForModel } from "./aa-tier.js";

describe("bandForOutputPrice", () => {
  it("bands by AA output price: Expensive from $5, Balanced from $1.50, Savings below", () => {
    expect(bandForOutputPrice(5)).toBe("expensive");
    expect(bandForOutputPrice(4.99)).toBe("balanced");
    expect(bandForOutputPrice(3.5)).toBe("balanced");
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
    expect(tierForModel({ id: "claude:sonnet-5.5", label: "Claude Sonnet 5.5" })).toBe("expensive");
  });

  it("drops an effort suffix before it looks up the price", () => {
    expect(
      tierForModel({ id: "ag:opus-5.5-high", label: "Antigravity · Claude Opus 5.5 High" }),
    ).toBe("expensive");
  });

  it("does not read the effort word for an unpriced model: the name decides", () => {
    const mystery = (effort: string) => ({
      id: `pool:venice/mystery:${effort}`,
      label: `Venice · Mystery · ${effort}`,
    });
    for (const effort of ["low", "medium", "high", "xhigh", "max"]) {
      expect(tierForModel(mystery(effort))).toBe("balanced");
    }
  });

  it("prices Grok 4.7 by its AA price, which is the same for every effort", () => {
    // AA lists Grok 4.7 at $6/M, so each effort row is in the top band; the effort picks among them (model-ladder).
    expect(tierForModel({ id: "grok-4.7:low", label: "Grok 4.7 · low" })).toBe("expensive");
    expect(tierForModel({ id: "grok-4.7:xhigh", label: "Grok 4.7 · xhigh" })).toBe("expensive");
  });

  it("tiers an unpriced model by its name, so Haiku max stays Savings", () => {
    expect(tierForModel({ id: "pool:venice/mystery-flash", label: "Venice · Mystery Flash" })).toBe(
      "savings",
    );
    expect(tierForModel({ id: "pool:venice/haiku-5-5", label: "Venice · Haiku 5.5 · max" })).toBe(
      "savings",
    );
    expect(tierForModel({ id: "pool:venice/mystery-opus", label: "Venice · Mystery Opus" })).toBe(
      "balanced",
    );
    // "Pro" in a name is not Expensive: DeepSeek V4 Pro is $3.96 on AA, so it sits in Balanced.
    expect(
      tierForModel({ id: "pool:venice/deepseek-v4-pro", label: "Venice · DeepSeek V4 Pro" }),
    ).toBe("balanced");
    expect(tierForModel({ id: "pool:venice/mystery", label: "Venice · Mystery" })).toBe("balanced");
  });

  it("never reads a CursorBench value: an unpriced model has no price", () => {
    expect(aaPriceOf({ id: "pool:venice/mystery", label: "Venice · Mystery" })).toBeUndefined();
  });
});
