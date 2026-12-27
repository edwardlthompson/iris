import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { routingBarRowsHtml } from "../www/ladder-routing-chart.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (name: string) => readFileSync(join(www, name), "utf8");

const row = (over: Record<string, unknown>) => ({
  label: "Model",
  leg: "Pool",
  tier: "free",
  aaScore: 40,
  frontier: false,
  downloadable: false,
  first: false,
  ...over,
});

describe("the routing ladder never says a model is tried first", () => {
  it("draws no 'tried first' label on a frontier rung, even when the page asks for one", () => {
    const html = routingBarRowsHtml(
      [row({ label: "Frontier A", frontier: true, first: true }), row({ label: "B" })],
      { scale: 50, tried: true },
    );
    expect(html).not.toContain("tried first");
    expect(html).toContain("Frontier A");
  });

  it("keeps the bold mark on the top score of a tier, which is a score and not a try order", () => {
    const html = routingBarRowsHtml([row({ label: "A", first: true }), row({ label: "B" })], {
      scale: 50,
    });
    expect(html).toContain('class="rrow first"');
    expect(html).not.toContain("tried first");
  });

  it("the plan view asks for no tried-first label", () => {
    const src = read("ladder-plan-view.js");
    expect(src).not.toContain("tried: true");
    expect(src).not.toContain("tried first");
    expect(src).not.toContain("reaches for first");
  });

  it("the chart's note says bold is the top score, and that stage 1 picks the model for each prompt", () => {
    const src = read("ladder-routing-chart.js");
    expect(src).not.toContain("first choice");
    expect(src).not.toContain("tried first");
    expect(src).toContain("Bold marks the top score in each tier");
    expect(src).toContain("stage 1 picks the model for each prompt");
  });

  it("the plan view's note names stage 1, not a first try", () => {
    const src = read("ladder-plan-view.js");
    expect(src).toContain("stage 1 picks the model for each prompt");
  });

  it("the model comments no longer describe a first try", () => {
    const src = read("ladder-plan-model.js");
    expect(src).not.toContain('"tried first"');
    expect(src).not.toContain("the model Iris reaches for");
  });
});
