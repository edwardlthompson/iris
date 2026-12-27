import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ES module shared with the phone's www bundle
import * as build from "../www/ladder-build.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

const DS = {
  generatedAt: "2026-12-01T06:00:00Z",
  models: [
    {
      id: "a/m1",
      name: "Anthropic: Model One",
      provider: "anthropic",
      contextLength: 200000,
      pricing: { outputPerM: 15 },
    },
    { id: "b/m2", name: "Beta Two", provider: "google", pricing: { outputPerM: 0.5 } },
    { id: "c/m3", name: "Gamma", provider: "openai" },
  ],
  scores: [
    { modelId: "a/m1", source: "aa", metric: "aa_frontiercode_2", value: 0.8, unit: "ratio" },
    { modelId: "a/m1", source: "aa", metric: "aa_terminal_bench_4", value: 0.6, unit: "ratio" },
    { modelId: "b/m2", source: "aa", metric: "aa_frontiercode_2", value: 0.5, unit: "ratio" },
    { modelId: "c/m3", source: "other", metric: "unrelated_metric", value: 0.9, unit: "ratio" },
  ],
};

describe("the shared benchmark build", () => {
  it("scores a model by the average of its benchmarks in the category", () => {
    const cards = build.buildCategoryCards(DS, "aa_coding_agent");
    const top = cards.find((c: { name: string }) => c.name === "Anthropic: Model One");
    expect(top.score).toBe(70);
    expect(top.steps).toBe("2 benches");
    expect(top.vendor).toBe("Anthropic");
  });

  it("drops models with no score in the category and lists the rest highest first", () => {
    const cards = build.buildCategoryCards(DS, "aa_coding_agent");
    expect(cards.map((c: { name: string }) => c.name)).toEqual([
      "Anthropic: Model One",
      "Beta Two",
    ]);
  });

  it("marks the Pareto frontier: no other card is cheaper and at least as good", () => {
    const cards = build.buildCategoryCards(DS, "aa_coding_agent");
    // Model One scores higher but costs more; Beta Two is cheaper and lower. Both sit on the frontier.
    expect(cards.map((c: { frontier: boolean }) => c.frontier)).toEqual([true, true]);
  });

  it("converts elo ratings onto the 0–100 scale", () => {
    // webdev: 1150–1850 maps onto 8–96, so 1500 sits at 52.
    expect(build.metricPct({ unit: "elo", value: 1500, metric: "webdev_elo" })).toBe(52);
    expect(build.metricPct({ unit: "elo", value: 1000, metric: "unknown_elo" })).toBeNull();
    expect(build.metricPct({ unit: "ratio", value: 0.25, metric: "x" })).toBe(25);
  });

  it("builds the CursorBench reference with each effort level and keeps the static rows it lacks", () => {
    const ds = {
      models: [
        {
          id: "a/m1",
          name: "Anthropic: Model One",
          provider: "anthropic",
          pricing: { outputPerM: 3 },
        },
      ],
      scores: [
        {
          modelId: "a/m1",
          source: "cursorbench",
          metric: "cursorbench_4_0_score",
          value: 0.5,
          unit: "ratio",
          setting: "high",
        },
        {
          modelId: "a/m1",
          source: "cursorbench",
          metric: "cursorbench_4_0_score",
          value: 0.4,
          unit: "ratio",
          setting: "low",
        },
      ],
    };
    const baseCards = [
      {
        name: "Static Row",
        score: 30,
        cost: 1,
        tokens: "1k",
        steps: "x",
        vendor: "Other",
        band: "Savings",
        frontier: true,
        left: 3,
        top: 4,
      },
    ];
    const cards = build.buildCursorbenchCards(ds, baseCards);
    expect(cards.map((c: { name: string }) => c.name)).toEqual([
      "Model One · high",
      "Model One · low",
      "Static Row",
    ]);
    expect(cards[2]).not.toHaveProperty("left");
  });
});

describe("the chart geometry", () => {
  const cards = build.buildCategoryCards(DS, "aa_coding_agent");
  const chart = build.chartFor(cards, { isImage: false });

  it("has one point per card, in the same order, with the company and performance colours", () => {
    expect(chart.points).toHaveLength(cards.length);
    expect(chart.points[0].colour.company).toMatch(/^#/);
    expect(chart.points[0].colour.tier).toBe("#ffb400"); // Expensive band
  });

  it("places a card by score from the top and by cost on a log axis", () => {
    // Score 70 on a 0–100 axis sits 30% down the page.
    expect(chart.points[0].top).toBe(30);
    // The dearer card is further right than the cheaper one.
    expect(chart.points[0].left).toBeGreaterThan(chart.points[1].left);
    for (const p of chart.points) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left).toBeLessThanOrEqual(100);
    }
  });

  it("precomputes the ticks and band regions the view draws", () => {
    expect(chart.scales.yTicks.map((t: { v: number }) => t.v)).toEqual([0, 25, 50, 75, 100]);
    expect(chart.scales.bands.map((b: { name: string }) => b.name)).toEqual([
      "Savings",
      "Balanced",
      "Expensive",
    ]);
    expect(chart.scales.cuts.map((c: { v: number }) => c.v)).toEqual([1.5, 5]);
  });

  it("joins a model's effort levels by cost, cheapest first", () => {
    const efforts = [
      {
        name: "Model · high",
        score: 80,
        cost: 5,
        vendor: "Anthropic",
        band: "Expensive",
        frontier: false,
      },
      {
        name: "Model · low",
        score: 60,
        cost: 1,
        vendor: "Anthropic",
        band: "Balanced",
        frontier: false,
      },
      { name: "Solo", score: 40, cost: 2, vendor: "Other", band: "Balanced", frontier: false },
    ];
    const curves = build.curveGroups(efforts);
    expect(curves).toHaveLength(1);
    expect(curves[0].base).toBe("Model");
    expect(curves[0].idx).toEqual([1, 0]);
  });
});

describe("the snapshot", () => {
  const snap = build.buildSnapshot(DS, { savedAt: 1234 });

  it("carries the cards and the chart for every category, with the export's data date", () => {
    // Version 4: the local rows say whether AA publishes an Intelligence Index for the model (indexed, benchAvg).
    expect(snap.version).toBe(4);
    expect(snap.savedAt).toBe(1234);
    expect(snap.dataDate).toBe("2026-12-01");
    expect(Object.keys(snap.charts).sort()).toEqual(Object.keys(snap.byCategory).sort());
    expect(Object.keys(snap.byCategory)).toContain("cursorbench");
  });

  it("uses a chart only while it matches its cards", () => {
    expect(build.snapshotChart(snap, "aa_coding_agent")).not.toBeNull();
    const stale = { ...snap, charts: { aa_coding_agent: { points: [] } } };
    expect(build.snapshotChart(stale, "aa_coding_agent")).toBeNull();
  });

  it("keeps every AA coding model in aaCoding, even past the chart's card cut", () => {
    const many = {
      ...DS,
      models: Array.from({ length: build.CARDS_PER_CATEGORY + 5 }, (_, i) => ({
        id: `x/m${i}`,
        name: `Model ${i}`,
        pricing: { outputPerM: 1 },
      })),
      scores: Array.from({ length: build.CARDS_PER_CATEGORY + 5 }, (_, i) => ({
        modelId: `x/m${i}`,
        source: "aa-api",
        metric: "aa_terminal_bench_4",
        value: (i + 1) / 100,
        unit: "ratio",
      })),
    };
    const full = build.buildSnapshot(many, { savedAt: 1 });
    expect(full.byCategory.aa_coding_agent).toHaveLength(build.CARDS_PER_CATEGORY);
    expect(full.aaCoding).toHaveLength(build.CARDS_PER_CATEGORY + 5);
    expect(full.aaCoding[0]).toEqual(
      expect.objectContaining({ name: expect.any(String), score: expect.any(Number) }),
    );
    expect(Object.keys(full.aaCoding[0]).sort()).toEqual(["cost", "name", "score"]);
  });

  it("covers a category only when it has cards, so anything else falls back", () => {
    expect(build.snapshotCovers(snap, "aa_coding_agent")).toBe(true);
    expect(build.snapshotCovers(snap, "image_nope")).toBe(false);
    expect(build.snapshotCovers(null, "aa_coding_agent")).toBe(false);
  });

  it("the bundled ladder-snapshot.json has a matching chart for every category it lists", () => {
    const bundled = JSON.parse(readFileSync(join(www, "ladder-snapshot.json"), "utf8"));
    const cats = Object.keys(bundled.byCategory);
    expect(cats.length).toBeGreaterThan(0);
    for (const cat of cats) {
      expect(build.snapshotChart(bundled, cat), `chart for ${cat}`).not.toBeNull();
    }
  });

  it("labels a benchmark row with no effort setting as an inferred default", () => {
    const cards = build.buildCategoryCards(DS, "aa_coding_agent");
    const m1 = cards.find((c: { name: string }) => c.name === "Anthropic: Model One");
    const efforts = m1.provenance.map((p: { effort: string }) => p.effort);
    expect(efforts).toContain(build.INFERRED_EFFORT);
  });
});
