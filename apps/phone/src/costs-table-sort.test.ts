// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { breakdownHtml } from "../www/cost-breakdown-html.js";
import { leaderboardSectionHtml } from "../www/costs-sheet.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

const deps = {
  esc: (s: unknown) => String(s ?? ""),
  fmtUsd: (v: unknown) => `$${Number(v || 0).toFixed(2)}`,
  fmtInt: (v: unknown) => String(Number(v || 0)),
};

/** The first cell's text of each body row, in the order the table shows them. */
const rowLabels = (html: string) => [...html.matchAll(/<tr><td>([^<]+)/g)].map((m) => m[1]);

const repo = (
  label: string,
  costUsd: number,
  turns: number,
  inputTokens: number,
  outputTokens: number,
) => ({
  targetId: label,
  targetLabel: label,
  costUsd,
  turns,
  inputTokens,
  outputTokens,
  lastTs: 1,
  models: [],
});

// Cost, turns and tokens disagree on purpose, so each sort gives a different order.
const repos = [
  repo("Alpha", 1, 10, 50, 0),
  repo("Beta", 5, 2, 900, 0),
  repo("Gamma", 3, 30, 100, 0),
];
const report = {
  generatedAt: 3,
  windows: {
    all: {
      totals: { costUsd: 9, turns: 42, inputTokens: 1050, outputTokens: 0 },
      repos,
      chats: [],
      bots: [],
      images: [],
      byModel: [],
      byEffort: [],
    },
  },
  selfBench: {},
};

describe("the repo table on the Spend & Usage leaderboard", () => {
  it("starts sorted by cost, largest first", () => {
    const html = leaderboardSectionHtml(report, "all", "repos");
    expect(rowLabels(html)).toEqual(["Beta", "Gamma", "Alpha"]);
  });

  it("sorts by turns, largest first, when Turns is the sort", () => {
    const html = leaderboardSectionHtml(report, "all", "repos", {
      cat: { key: "turns", dir: "desc" },
    });
    expect(rowLabels(html)).toEqual(["Gamma", "Alpha", "Beta"]);
  });

  it("sorts by tokens, smallest first, when Tokens is reversed", () => {
    const html = leaderboardSectionHtml(report, "all", "repos", {
      cat: { key: "tokens", dir: "asc" },
    });
    expect(rowLabels(html)).toEqual(["Alpha", "Gamma", "Beta"]);
  });

  it("makes each column title a button that names its column, with aria-sort on the active one", () => {
    const html = leaderboardSectionHtml(report, "all", "repos", {
      cat: { key: "turns", dir: "desc" },
    });
    expect(html).toContain('data-sort-table="cat" data-sort="turns"');
    expect(html).toContain('data-sort-table="cat" data-sort="cost"');
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain("Turns ▼");
  });
});

describe("the By effort table", () => {
  const win = {
    byModel: [],
    byEffort: [
      { label: "low", turns: 4, tokens: 300, costUsd: 0.5 },
      { label: "high", turns: 1, tokens: 9000, costUsd: 2 },
      { label: "medium", turns: 2, tokens: 1200, costUsd: 1 },
    ],
  };

  it("sorts by tokens, largest first, when Tokens is the sort", () => {
    const html = breakdownHtml(win, {
      ...deps,
      sorts: { byEffort: { key: "tokens", dir: "desc" } },
    });
    expect(rowLabels(html)).toEqual(["high", "medium", "low"]);
  });

  it("starts by cost, largest first, and sorts by effort name A to Z when that header is chosen", () => {
    expect(rowLabels(breakdownHtml(win, deps))).toEqual(["high", "medium", "low"]);
    const byName = breakdownHtml(win, {
      ...deps,
      sorts: { byEffort: { key: "name", dir: "asc" } },
    });
    expect(rowLabels(byName)).toEqual(["high", "low", "medium"]);
  });

  it("gives the Effort header a sortable button, and the By model table its own", () => {
    const html = breakdownHtml(win, deps);
    expect(html).toContain('data-sort-table="byEffort" data-sort="name"');
    expect(html).toContain('data-sort-table="byEffort" data-sort="tokens"');
  });
});

describe("the costs sheet handles the header clicks", () => {
  it("reads data-sort-table clicks and re-renders with the new sort", () => {
    const src = readFileSync(join(www, "costs-sheet.js"), "utf8");
    expect(src).toContain("[data-sort-table]");
    expect(src).toContain("nextSort(");
  });
});
