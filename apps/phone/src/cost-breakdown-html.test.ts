import { describe, expect, it } from "vitest";
import { breakdownHtml } from "../www/cost-breakdown-html.js";

const deps = {
  esc: (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  fmtUsd: (n: number) => `$${Number(n).toFixed(2)}`,
  fmtInt: (n: number) => Number(n || 0).toLocaleString("en-US"),
};

const win = {
  byModel: [{ label: "Claude Opus 5.5", turns: 3, tokens: 1200, costUsd: 0.75 }],
  byEffort: [{ label: "high", turns: 3, tokens: 1200, costUsd: 0.75 }],
};

describe("breakdownHtml", () => {
  it("draws a By model and a By effort table with turns, tokens and cost", () => {
    const html = breakdownHtml(win, deps);
    expect(html).toContain("By model");
    expect(html).toContain("By effort");
    expect(html).toContain(
      '<td>Claude Opus 5.5</td><td class="num">3</td><td class="num">1,200</td><td class="num">$0.75</td>',
    );
    // The Effort title sorts its table. Cost is the default sort, so Effort is not the sorted column.
    expect(html).toContain(
      '<th aria-sort="none"><button type="button" class="costLbSortBtn" data-sort-table="byEffort" data-sort="name">Effort</button></th>',
    );
  });

  it("says so for a section with no turns", () => {
    const html = breakdownHtml({ byModel: [], byEffort: [] }, deps);
    expect(html).toContain("No model turns in this window.");
    expect(html).toContain("No effort levels in this window.");
  });

  it("escapes labels", () => {
    const html = breakdownHtml(
      { byModel: [{ label: "<img onerror=x>", turns: 1, tokens: 1, costUsd: 0 }], byEffort: [] },
      deps,
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img onerror=x&gt;");
  });

  it("draws nothing without a window summary", () => {
    expect(breakdownHtml(undefined, deps)).toBe("");
    expect(breakdownHtml(null, deps)).toBe("");
  });
});
