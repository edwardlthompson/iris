import { describe, expect, it } from "vitest";
import {
  COST_TICKS,
  SCORE_TICKS,
  chartPlace,
  bandCounts,
  byScore,
  detailLines,
  formatCost,
  formatTokens,
  frontierCards,
  ladderCards,
  routeState,
  servedVendors,
  vendorCounts,
} from "../www/ladder-model.js";

describe("the ladder data", () => {
  it("has the 75 cards from the ladder page, each with a place on the chart", () => {
    const cards = ladderCards();
    expect(cards).toHaveLength(75);
    for (const c of cards) {
      expect(c.score).toBeGreaterThan(0);
      expect(c.cost).toBeGreaterThan(0);
      expect(c.left).toBeGreaterThanOrEqual(0);
      expect(c.left).toBeLessThanOrEqual(100);
      expect(c.top).toBeGreaterThanOrEqual(0);
      expect(c.top).toBeLessThanOrEqual(100);
    }
  });

  it("keeps the first card's name, score and cost, and places it on the fixed scales", () => {
    const first = ladderCards()[0];
    expect(first).toMatchObject({ name: "Claude Fable 5.2 · max", score: 60, cost: 32.79 });
    // Score 60 sits 40 % down the page; $32.79 sits at 117 % of $0.01 to $100 on the log axis, so it is clamped to the edge.
    expect(first.top).toBeCloseTo(40, 3);
    expect(first.left).toBeCloseTo(((Math.log10(32.79) - -2) / (2 - -2)) * 100, 3);
  });

  it("has a fixed score axis from 0 to 100 % and a log cost axis from $0.01 to $100, with every card inside", () => {
    expect(SCORE_TICKS).toEqual([0, 25, 50, 75, 100]);
    expect(COST_TICKS).toEqual([0.01, 0.1, 1, 10, 100]);
    for (const c of ladderCards()) {
      expect(c.top).toBeGreaterThanOrEqual(0);
      expect(c.top).toBeLessThanOrEqual(100);
      expect(c.left).toBeGreaterThanOrEqual(0);
      expect(c.left).toBeLessThanOrEqual(100);
    }
    expect(chartPlace(50, 1).left).toBeCloseTo(50, 6);
    expect(chartPlace(50, 1).top).toBeCloseTo(50, 6);
  });

  it("counts the bands, the frontier and the vendors", () => {
    const cards = ladderCards();
    expect(bandCounts(cards)).toEqual({ Expensive: 22, Balanced: 23, Savings: 30 });
    expect(frontierCards(cards)).toHaveLength(16);
    expect(vendorCounts(cards)).toEqual({
      Anthropic: 35,
      OpenAI: 15,
      DeepSeek: 4,
      "Meta (Muse)": 6,
      "Zhipu (GLM)": 6,
      Google: 5,
      Grok: 4,
    });
  });
});

describe("what is routed now", () => {
  it("counts a vendor as served only while its leg is connected", () => {
    expect(servedVendors([{ id: "claude", connected: true, quotaRoom: true }])).toEqual([
      "Anthropic",
    ]);
    expect(servedVendors([{ id: "claude", connected: false, quotaRoom: true }])).toEqual([]);
    expect(servedVendors([{ id: "grok", connected: true, quotaRoom: true }])).toEqual(["Grok"]);
    expect(servedVendors([{ id: "cursor", connected: true, quotaRoom: true }])).toEqual([]);
  });

  it("keeps a connected program lit while it is out of quota, since the user still has access", () => {
    expect(servedVendors([{ id: "claude", connected: true, quotaRoom: false }])).toEqual([
      "Anthropic",
    ]);
    expect(servedVendors([{ id: "claude", connected: true }])).toEqual(["Anthropic"]);
    expect(servedVendors([{ id: "grok", connected: true, quotaOk: true }])).toEqual(["Grok"]);
    expect(servedVendors([{ id: "grok", connected: true, quotaOk: false }])).toEqual(["Grok"]);
  });

  it("does not count a bare pool leg; Venice models count through poolModels", () => {
    expect(servedVendors([{ id: "pool", connected: true, quotaRoom: true }])).toEqual([]);
  });

  it("dims a row whose vendor is not served, and leaves a served vendor's rows lit", () => {
    const cards = ladderCards();
    const gpt = cards.find((c) => c.vendor === "OpenAI");
    const claude = cards.find((c) => c.vendor === "Anthropic");
    expect(routeState(gpt, ["Anthropic"])).toBe("not-routed");
    expect(routeState(claude, ["Anthropic"])).toBe("routed");
  });
});

describe("order and the detail text", () => {
  it("orders by score, and a tie goes to the cheaper model", () => {
    const names = byScore(ladderCards()).map((c) => c.name);
    expect(names[0]).toBe("Claude Fable 5.2 · max");
    expect(names.indexOf("Claude Opus 5.5 · high")).toBeLessThan(
      names.indexOf("Claude Opus 5.5 · xhigh"),
    );
  });

  it("formats the cost to the cent and the tokens in thousands", () => {
    expect(formatCost(32.79)).toBe("$32.79");
    expect(formatCost(0.03)).toBe("$0.03");
    expect(formatTokens(352794)).toBe("352.8k");
    expect(formatTokens(3288)).toBe("3.3k");
  });

  it("shows a dash, not NaN, when the host gives no token count", () => {
    expect(formatTokens(undefined)).toBe("—");
    expect(formatTokens(null)).toBe("—");
  });

  it("lists a card's details, and says when its vendor is not routed", () => {
    const card = ladderCards()[0];
    expect(detailLines(card, [])).toContainEqual(["Score", "60%"]);
    expect(detailLines(card, [])).toContainEqual(["Route", "not routed"]);
    expect(detailLines(card, ["Anthropic"])).toContainEqual(["Route", "ready now"]);
  });
});

describe("servedVendors with Venice poolModels", () => {
  it("includes pool-served vendors (GPT, Gemini, DeepSeek, GLM, Muse) when poolModels are provided", async () => {
    const { servedVendors } = await import("../www/ladder-model.js");
    const served = servedVendors(
      [{ id: "claude", connected: true, quotaOk: true }],
      [
        "venice/gpt-5.6",
        "venice/gemini-4-neon",
        "venice/deepseek-v4-1-flash",
        "venice/z-ai-glm-5-3",
        "venice/muse-spark-1.3",
      ],
    );
    expect(served).toEqual(
      expect.arrayContaining(["Anthropic", "OpenAI", "Google", "DeepSeek", "GLM", "Muse"]),
    );
  });
});
