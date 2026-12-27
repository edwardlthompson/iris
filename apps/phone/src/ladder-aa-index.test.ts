import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as build from "../www/ladder-build.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, "../www", file), "utf8");

type LocalRow = { name: string; score: number | null; indexed: boolean };

describe("AA Intelligence Index by model", () => {
  it("maps each model to its index, keeps the first numeric row, and ignores other metrics", () => {
    const scores = [
      { modelId: "a", metric: "aa_intelligence_index", value: 30 },
      { modelId: "a", metric: "aa_intelligence_index", value: 99 },
      { modelId: "b", metric: "aa_gpqa", value: 80 },
      { modelId: "c", metric: "aa_intelligence_index", value: "n/a" },
      { modelId: "d", metric: "aa_intelligence_index", value: 12.34 },
    ];
    const map = build.aaIntelligenceIndexById(scores);
    expect(map.get("a")).toBe(30);
    expect(map.has("b")).toBe(false);
    expect(map.has("c")).toBe(false);
    expect(map.get("d")).toBe(12.3);
  });
});

describe("the AA-tested local list ranks by AA's Intelligence Index", () => {
  const snap = JSON.parse(read("ladder-snapshot.json")) as {
    aaLocal: LocalRow[];
    byCategory: { aa_local: Array<{ indexed?: boolean }> };
  };

  it("every local row says whether AA publishes its index", () => {
    expect(snap.aaLocal.length).toBeGreaterThan(0);
    expect(snap.aaLocal.every((r) => typeof r.indexed === "boolean")).toBe(true);
  });

  it("only indexed models carry a score; the rest carry none, not a benchmark average", () => {
    expect(snap.aaLocal.filter((r) => r.indexed).every((r) => typeof r.score === "number")).toBe(
      true,
    );
    expect(snap.aaLocal.filter((r) => !r.indexed).every((r) => r.score === null)).toBe(true);
  });

  it("AA publishes an index for 14 of the 104 local models that have a fitting build (AA's public leaderboard, read 2026-12-25)", () => {
    expect(snap.aaLocal.length).toBe(104);
    expect(snap.aaLocal.filter((r) => r.indexed).length).toBe(14);
  });

  it("the ladder's local category marks each model, so the chart can plot only the indexed ones", () => {
    expect(snap.byCategory.aa_local.every((c) => typeof c.indexed === "boolean")).toBe(true);
    expect(snap.byCategory.aa_local.filter((c) => c.indexed).length).toBe(14);
  });

  it("every indexed local row credits Artificial Analysis and carries the date it was read", () => {
    const indexed = snap.aaLocal.filter((r) => r.indexed);
    expect(indexed.length).toBe(14);
    expect(
      indexed.every(
        (r) => r.indexSource === "Artificial Analysis" && r.indexRead === snap.dataDate,
      ),
    ).toBe(true);
  });

  it("the shipped local chart plots only the 14 indexed models, never the unscored ones", () => {
    expect(snap.charts.aa_local.points).toHaveLength(14);
  });
});

describe("a snapshot's chart matches the cards it plots", () => {
  it("counts only the plotted cards: an unscored local model is listed but not counted", () => {
    const snap = {
      byCategory: {
        aa_local: [
          { name: "A", indexed: true },
          { name: "B", indexed: false },
        ],
      },
      charts: { aa_local: { points: [{ name: "A" }] } },
    };
    expect(build.snapshotChart(snap, "aa_local")).not.toBeNull();
    const counted = { ...snap, charts: { aa_local: { points: [{ name: "A" }, { name: "B" }] } } };
    expect(build.snapshotChart(counted, "aa_local")).toBeNull();
  });
});

describe("the ladder view lists unscored local models without plotting them", () => {
  const view = read("ladder-view.js");

  it("keeps unscored local models apart from the plotted cards, and says so", () => {
    expect(view).toContain("unscoredLocal");
    expect(view).toContain("No AA Intelligence Index");
  });

  it("credits Artificial Analysis and the read date on the local list", () => {
    expect(view).toContain("Artificial Analysis, read");
  });

  it("labels the local list's scores as the AA index, not as a percentage", () => {
    expect(view).toMatch(/aaOnly \? `AA \$\{c\.score\}` : `\$\{c\.score\}%`/);
  });

  it("dims the unscored rows with the shared not-routed class, not inline opacity or a hex colour", () => {
    expect(view).toContain('class="lrow not-routed"');
    expect(view).toContain(".lunscored{");
    expect(view).not.toContain('style="opacity:0.6"');
  });
});
