import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as build from "../www/ladder-build.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, "../www", file), "utf8");

type Card = { name: string; score: number; cost: number; band: string; vendor: string };
const card = (name: string, cost: number): Card => ({
  name,
  score: 50,
  cost,
  band: "",
  vendor: "V",
});

describe("benchmark chart tier shading", () => {
  it("shades each tier's cost range, so every dot sits in its own band", () => {
    const cards = [card("cheap", 0.8), card("mid", 3), card("pricey", 9)].map((c) => ({
      ...c,
      band: build.bandForCost(c.cost),
    }));
    const chart = build.chartFor(cards, { isImage: false });
    const bands = chart.scales.bands as Array<{ name: string; l: number; r: number }>;
    expect(bands.map((b) => b.name)).toEqual(["Savings", "Balanced", "Expensive"]);
    chart.points.forEach((p, i) => {
      const band = bands.find((b) => b.name === cards[i]!.band)!;
      expect(p.left).toBeGreaterThanOrEqual(band.l);
      expect(p.left).toBeLessThanOrEqual(band.r);
    });
  });

  it("draws the tier regions and dividers on the chart and in the saved PNG", () => {
    const view = read("ladder-view.js");
    expect(view).toContain("lband-bg");
    expect(view).toContain("lband-div");
    expect(view).toContain("scales.bands");
    expect(view).toContain("scales.cuts");
    expect(view).toContain("Shaded tier regions");
  });

  it("reads each card's band from its plotted cost, not from a stored tier", () => {
    const view = read("ladder-view.js");
    expect(view).toContain('band: c.band === "Free" ? "Free" : bandForCost(c.cost)');
    const stale = build.buildCursorbenchCards({ models: [], scores: [] }, [
      {
        name: "Claude Opus 5 · low",
        score: 40,
        cost: 4.87,
        tokens: 0,
        steps: "",
        vendor: "V",
        band: "Expensive",
      },
    ]);
    expect(stale[0]!.band).toBe("Balanced");
  });
});
