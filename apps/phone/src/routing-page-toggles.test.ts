import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { combinedTierRows, pageRows, scoredRows } from "../www/ladder-plan-model.js";
import { tierLegendHtml } from "../www/ladder-routing-chart.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const page = readFileSync(join(www, "ladder-plan-view.js"), "utf8");

/** A row as the page builds it: `value` is the AA score, or null when the model is untested. */
const row = (label: string, value: number | null, tier: string | null = null) => ({
  label,
  leg: "Venice pool",
  score: value === null ? "no AA score" : `AA ${value}%`,
  value,
  tier,
});

describe("scoredRows: Hide untested", () => {
  it("drops the untested models and keeps the rest in their order", () => {
    const shown = scoredRows([row("A", 30), row("B", null), row("C", 50)]);
    expect(shown.map((r) => r.label)).toEqual(["A", "C"]);
  });

  it("hides the router's first choice when it is untested, so no tried-first mark shows for a hidden model", () => {
    const shown = scoredRows(pageRows([row("A", null), row("B", 40)]));
    expect(shown.map((r) => r.label)).toEqual(["B"]);
    expect(shown.some((r) => r.first)).toBe(false);
  });
});

describe("combinedTierRows: one list by score across the tiers", () => {
  const tiers = [
    { key: "savings", rows: [row("Haiku", 33, "savings"), row("Luna", null, "savings")] },
    { key: "balanced", rows: [row("Opus", 52, "balanced")] },
    { key: "expensive", rows: [row("Fable", 70, "expensive"), row("Sonnet", 33, "expensive")] },
  ];

  it("orders every tier's models highest score first, with untested models last", () => {
    expect(combinedTierRows(tiers).map((r) => r.label)).toEqual([
      "Fable",
      "Opus",
      "Haiku",
      "Sonnet",
      "Luna",
    ]);
  });

  it("keeps each row's own tier, so its colour still matches its tier", () => {
    const tierOf = Object.fromEntries(combinedTierRows(tiers).map((r) => [r.label, r.tier]));
    expect(tierOf).toEqual({
      Fable: "expensive",
      Opus: "balanced",
      Haiku: "savings",
      Sonnet: "expensive",
      Luna: "savings",
    });
  });

  it("gives a row with no tier the tier of the list it came from", () => {
    const untiered = [{ key: "savings", rows: [row("Plain", 20, null)] }];
    expect(combinedTierRows(untiered)[0]?.tier).toBe("savings");
  });

  it("keeps the tried-first mark each tier gives its own router first choice", () => {
    const firsts = combinedTierRows(tiers)
      .filter((r) => r.first)
      .map((r) => r.label);
    expect(firsts).toEqual(["Fable", "Opus", "Haiku"]);
  });

  it("keeps the tier order for models with equal scores", () => {
    const tied = [
      { key: "savings", rows: [row("Cheap", 40, "savings")] },
      { key: "expensive", rows: [row("Dear", 40, "expensive")] },
    ];
    expect(combinedTierRows(tied).map((r) => r.label)).toEqual(["Cheap", "Dear"]);
  });
});

describe("tierLegendHtml: the colour key for the one-list view", () => {
  it("names each tier with its colour, in order from Savings to Expensive", () => {
    const html = tierLegendHtml();
    expect(html).toContain('aria-label="Tier colours"');
    const savings = html.indexOf("Savings");
    const balanced = html.indexOf("Balanced");
    const expensive = html.indexOf("Expensive");
    expect(savings).toBeGreaterThan(-1);
    expect(savings).toBeLessThan(balanced);
    expect(balanced).toBeLessThan(expensive);
    expect(html).toContain("#4caf50");
    expect(html).toContain("#2196f3");
    expect(html).toContain("#e91e63");
  });
});

describe("the Routing ladder page's toggles", () => {
  it("draws both toggles at the top of the page, before the rung bars, both off by default", () => {
    expect(page).toContain('id="lpHideUntested"');
    expect(page).toContain("Hide untested</label>");
    expect(page).toContain('id="lpCombined"');
    expect(page).toContain("One list by score</label>");
    expect(page.indexOf("${controlsHtml()}")).toBeGreaterThan(-1);
    expect(page.indexOf("${controlsHtml()}")).toBeLessThan(
      page.indexOf("${rungSectionHtml(view.rungBars"),
    );
  });

  it("draws the one-list view from the combined rows, with the tier colour key", () => {
    expect(page).toContain("combinedTierRows(view.tiers)");
    expect(page).toContain("tierLegendHtml()");
    expect(page).toContain("All tiers, highest score first");
  });

  it("applies Hide untested through the scored filter to the lists on the page", () => {
    expect(page).toContain("scoredRows(");
  });

  it("remembers both toggles between visits and redraws when one changes", () => {
    expect(page).toContain('"iris.routingLadder.prefs"');
    expect(page).toContain('addEventListener("change"');
    expect(page).toContain("ladderPlanHtml(plan, pageOptions())");
  });
});
