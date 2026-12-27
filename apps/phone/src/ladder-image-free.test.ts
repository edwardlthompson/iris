import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as build from "../www/ladder-build.js";
import * as side from "../www/ladder-side-list.js";
import { imageLadderCards } from "../www/image-ladder-data.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, "../www", file), "utf8");

type Band = { name: string; l?: number; r?: number };

describe("local image generators are free models, like the local language list", () => {
  it("tags every local image row Free, not Savings", () => {
    const local = imageLadderCards("image_local");
    expect(local.length).toBeGreaterThan(0);
    expect(local.every((c) => c.band === "Free")).toBe(true);
  });

  it("a local image list is a free-only list", () => {
    expect(build.isFreeOnly(imageLadderCards("image_local"))).toBe(true);
  });
});

describe("local image dots sit in the middle, not on the left edge", () => {
  it("a free-only image list puts every dot in the free column, with one Free band and no price ticks", () => {
    const chart = build.chartFor(imageLadderCards("image_local"), { isImage: true });
    expect(chart.points.every((p) => p.left === build.FREE_COLUMN_LEFT)).toBe(true);
    expect(chart.scales.bands.map((b: Band) => b.name)).toEqual(["Free"]);
    expect(chart.scales.xTicks).toEqual([]);
  });

  it("a mixed image list keeps its price bands, and its local dots sit in the middle of the Savings band", () => {
    const cards = imageLadderCards("image_all");
    const chart = build.chartFor(cards, { isImage: true });
    const savings = (chart.scales.bands as Band[]).find((b) => b.name === "Savings");
    expect(savings).toBeDefined();
    const mid = (savings!.r! as number) / 2;
    const localLefts = chart.points.filter((_, i) => cards[i]!.band === "Free").map((p) => p.left);
    expect(localLefts.length).toBeGreaterThan(0);
    for (const left of localLefts) expect(left).toBeCloseTo(mid, 6);
    const hosted = cards
      .map((c, i) => ({ cost: c.cost, left: chart.points[i]!.left, band: c.band }))
      .filter((h) => h.band !== "Free")
      .sort((a, z) => a.cost - z.cost);
    for (let i = 1; i < hosted.length; i++)
      expect(hosted[i]!.left).toBeGreaterThanOrEqual(hosted[i - 1]!.left);
  });
});

describe("legend bands", () => {
  it("a text list with no local models keeps its three price bands", () => {
    const cards = [{ band: "Savings" }, { band: "Expensive" }];
    expect(side.legendBandsFor(cards, false).map((b) => b.name)).toEqual([
      "Expensive",
      "Balanced",
      "Savings",
    ]);
  });

  it("a local-only image list shows only the Free band", () => {
    expect(side.legendBandsFor(imageLadderCards("image_local"), true).map((b) => b.name)).toEqual([
      "Free",
    ]);
  });

  it("a mixed image list shows its price bands and Free", () => {
    const names = side.legendBandsFor(imageLadderCards("image_all"), true).map((b) => b.name);
    expect(names).toContain("Savings");
    expect(names).toContain("Free");
  });
});

describe("side list", () => {
  it("topPerBand keeps each band's best four, best first, with each card's index in the chart", () => {
    const cards = [
      { name: "a", score: 10, band: "Savings" },
      { name: "b", score: 90, band: "Savings" },
      { name: "c", score: 70, band: "Expensive" },
      { name: "d", score: 50, band: "Savings" },
      { name: "e", score: 30, band: "Savings" },
      { name: "f", score: 20, band: "Savings" },
    ];
    const groups = side.topPerBand(
      cards,
      [{ name: "Expensive" }, { name: "Balanced" }, { name: "Savings" }],
      4,
    );
    expect(groups.map((g) => g.band.name)).toEqual(["Expensive", "Savings"]);
    expect(groups[1]!.picks.map((p) => p.c.name)).toEqual(["b", "d", "e", "f"]);
    expect(groups[1]!.picks.map((p) => p.idx)).toEqual([1, 3, 4, 5]);
  });

  it("recognises image categories by their prefix only", () => {
    expect(side.isImageCategory("image_all")).toBe(true);
    expect(side.isImageCategory("image_local")).toBe(true);
    expect(side.isImageCategory("aa_local")).toBe(false);
  });
});

describe("ladder view wiring for image categories", () => {
  const view = read("ladder-view.js");

  it("draws the band legend from one shared rule, so a mixed image list gets its Free band", () => {
    expect(view).toContain("legendBandsFor(");
    expect(view).not.toContain("if (!isImg && isFreeOnly(cards))");
  });

  it("gives image categories a side list of names: the ranked free list, or each band's top four", () => {
    expect(view).toContain("topPerBand(");
  });

  it("takes no routing overlay on image categories, so their dots are never dimmed as unfunded", () => {
    expect(view).toContain("isImageCategory(category)");
  });
});
