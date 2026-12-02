import { describe, expect, it } from "vitest";
import { ladderCards } from "../www/ladder-model.js";
import {
  accessOf,
  cardColour,
  frontierPath,
  legendFor,
  vendorColour,
} from "../www/ladder-access.js";

const cards = ladderCards();
const legs = [
  { id: "claude", connected: true, quotaRoom: true },
  { id: "grok", connected: false, quotaRoom: true },
];

describe("colour switch (Sprint 37, row 77)", () => {
  it("gives one colour per vendor, and a different one to each vendor", () => {
    const byVendor = new Map<string, Set<string>>();
    for (const c of cards) {
      const set = byVendor.get(c.vendor) ?? new Set<string>();
      set.add(vendorColour(c.vendor, cards));
      byVendor.set(c.vendor, set);
    }
    for (const [vendor, colours] of byVendor) expect(colours.size, vendor).toBe(1);
    const all = [...byVendor.values()].map((s) => [...s][0]);
    expect(new Set(all).size).toBe(byVendor.size);
  });

  it("paints by band in Performance and by vendor in Company", () => {
    const card = cards.find((c) => c.vendor === "Anthropic") as (typeof cards)[number];
    expect(cardColour(card, "performance", cards)).not.toBe(cardColour(card, "company", cards));
  });

  it("the legend lists exactly the colours on the chart, in either mode", () => {
    for (const mode of ["performance", "company"] as const) {
      const used = new Set(cards.map((c) => cardColour(c, mode, cards)));
      const legend = new Set(legendFor(cards, mode).map((entry) => entry.colour));
      expect(legend).toEqual(used);
    }
  });
});

describe("access and the frontier line (Sprint 37, row 78)", () => {
  it("names the program for a company a connected leg serves", () => {
    const claude = cards.find((c) => c.vendor === "Anthropic") as (typeof cards)[number];
    expect(accessOf(claude, legs)).toEqual({ served: true, program: "Claude Code" });
  });

  it("shows a company no connected leg serves as not set up, with no program", () => {
    const openai = cards.find((c) => c.vendor === "OpenAI") as (typeof cards)[number];
    expect(accessOf(openai, legs)).toEqual({ served: false, program: null });
  });

  it("a Grok card is not set up while the Grok leg is disconnected", () => {
    const grok = cards.find((c) => c.vendor === "Grok") as (typeof cards)[number];
    expect(accessOf(grok, legs).served).toBe(false);
  });

  it("joins the frontier cards by a line in cost order", () => {
    const points = frontierPath(cards);
    const frontier = cards.filter((c) => c.frontier);
    expect(points).toHaveLength(frontier.length);
    const costs = frontier.slice().sort((a, b) => a.cost - b.cost);
    expect(points[0]).toEqual({ left: costs[0].left, top: costs[0].top });
    expect(points[points.length - 1]).toEqual({
      left: costs[costs.length - 1].left,
      top: costs[costs.length - 1].top,
    });
  });
});
