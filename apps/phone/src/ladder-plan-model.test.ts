import { describe, expect, it } from "vitest";
import {
  DEFAULT_RUNG_CATEGORY,
  LEG_NAMES,
  ladderPlanView,
  pageRows,
  rungBar,
  rungHue,
  scoreText,
  sortByScore,
} from "../www/ladder-plan-model.js";

const plan = {
  aaAvailable: true,
  tiers: [
    {
      tier: "savings",
      models: [
        {
          id: "claude:haiku-5.5",
          label: "Claude Haiku 5.5",
          leg: "claude",
          tier: "savings",
          aaScore: 48,
        },
        { id: "pool:x", label: "DeepSeek V4.1 Flash", leg: "pool", tier: "savings", aaScore: null },
      ],
    },
    { tier: "expensive", models: [] },
  ],
  complications: [
    {
      category: "aa_math",
      title: "Math and proofs",
      models: [
        {
          id: "claude:fable-5.2",
          label: "Claude Fable 5.2",
          leg: "claude",
          tier: "expensive",
          aaScore: 70,
        },
      ],
    },
  ],
};

describe("ladderPlanView", () => {
  it("names each tier and keeps its models in order, first row first", () => {
    const view = ladderPlanView(plan);
    expect(view.tiers.map((t) => t.title)).toEqual(["Savings", "Expensive"]);
    expect(view.tiers[0]!.rows[0]).toEqual({
      id: "claude:haiku-5.5",
      label: "Claude Haiku 5.5",
      legId: "claude",
      leg: "Claude Code",
      score: "AA 48%",
      value: 48,
      tier: "savings",
    });
  });

  it("marks unscored models plainly and maps the leg to its name", () => {
    const row = ladderPlanView(plan).tiers[0]!.rows[1]!;
    expect(row).toEqual({
      id: "pool:x",
      label: "DeepSeek V4.1 Flash",
      legId: "pool",
      leg: "Venice pool",
      score: "no AA score",
      value: null,
      tier: "savings",
    });
  });

  it("lists each complication type under its own title", () => {
    const view = ladderPlanView(plan);
    expect(view.complications).toEqual([
      {
        key: "aa_math",
        title: "Math and proofs",
        rows: [
          {
            id: "claude:fable-5.2",
            label: "Claude Fable 5.2",
            legId: "claude",
            leg: "Claude Code",
            score: "AA 70%",
            value: 70,
            tier: "expensive",
          },
        ],
      },
    ]);
    expect(view.aaAvailable).toBe(true);
  });

  it("returns empty tiers/complications and populated image ladders for a missing plan", () => {
    const view = ladderPlanView(null);
    expect(view.aaAvailable).toBe(false);
    expect(view.tiers).toEqual([]);
    expect(view.complications).toEqual([]);
    expect(view.imageLadders.map((l) => l.key)).toEqual([
      "image_local",
      "image_unrestricted",
      "image_restricted",
    ]);
    expect(view.imageLadders[0]!.rows[0]!.label).toContain("FLUX.2-dev");
    expect(view.imageLadders[1]!.rows[0]!.label).toContain("Lustify v8");
  });
});

describe("the page's lists, highest score first", () => {
  const row = (label: string, value: number | null) => ({
    label,
    leg: "Venice pool",
    score: value === null ? "no AA score" : `AA ${value}%`,
    value,
    tier: "balanced",
  });

  it("sorts a list from the highest score down, with untested models last", () => {
    const sorted = sortByScore([row("A", 30), row("B", null), row("C", 50), row("D", 40)]);
    expect(sorted.map((r) => r.label)).toEqual(["C", "D", "A", "B"]);
  });

  it("keeps the router's order for ties and for untested models", () => {
    const sorted = sortByScore([row("A", 40), row("B", null), row("C", 40), row("D", null)]);
    expect(sorted.map((r) => r.label)).toEqual(["A", "C", "B", "D"]);
  });

  it("marks the top score bold, never the router's first pick", () => {
    const rows = pageRows([row("A", 30), row("B", null), row("C", 50)]);
    expect(rows.map((r) => r.label)).toEqual(["C", "A", "B"]);
    expect(rows.filter((r) => r.first).map((r) => r.label)).toEqual(["C"]);
  });

  it("marks nothing bold when no model in the list has a score", () => {
    expect(pageRows([row("A", null), row("B", null)]).some((r) => r.first)).toBe(false);
  });

  it("returns nothing for an empty list", () => {
    expect(pageRows([])).toEqual([]);
  });
});

describe("scoreText and LEG_NAMES", () => {
  it("shows a score as AA percent, and an unlisted model as no AA score", () => {
    expect(scoreText(61)).toBe("AA 61%");
    expect(scoreText(null)).toBe("no AA score");
  });

  it("names every leg the host can route to", () => {
    expect(Object.keys(LEG_NAMES).sort()).toEqual(
      ["antigravity", "claude", "codex", "cursor", "grok", "llamacpp", "ollama", "pool"].sort(),
    );
  });
});

const rung = (index: number, label: string, score: number, price: number, funded = true) => ({
  index,
  label,
  leg: "pool",
  score,
  price,
  funded,
});
const complicationWith = (
  rungs: ReturnType<typeof rung>[],
  caps = { savings: -1, balanced: -1, expensive: -1 },
) => ({
  category: "aa_coding_agent",
  title: "Coding agent work",
  models: [],
  rungs,
  caps,
});

describe("rung bar", () => {
  it("spreads the hue from violet (270) down to red (0) across the rungs", () => {
    expect(rungHue(0, 3)).toBe(270);
    expect(rungHue(1, 3)).toBe(135);
    expect(rungHue(2, 3)).toBe(0);
    expect(rungHue(0, 1)).toBe(270);
  });

  it("gives equal-width segments that name the model, its score and its output price", () => {
    const bar = rungBar(
      complicationWith([
        rung(0, "Gemma 4 31B", 33.3, 0.34),
        rung(1, "Qwen 3.6 Plus", 43.9, 1.95),
        rung(2, "GPT-6.1 Terra", 48.8, 5),
      ]),
    );
    expect(bar.segments.map((s) => s.widthPct)).toEqual([33.33, 33.33, 33.33]);
    expect(bar.segments[1]).toMatchObject({
      label: "Qwen 3.6 Plus",
      score: "AA 43.9%",
      price: "$1.95/M",
      hue: 135,
    });
  });

  it("dims an unfunded rung", () => {
    const bar = rungBar(complicationWith([rung(0, "A", 30, 1), rung(1, "B", 40, 3, false)]));
    expect(bar.segments.map((s) => s.funded)).toEqual([true, false]);
  });

  it("marks where each cap clips the bar, at the end of the rung it allows", () => {
    const bar = rungBar(
      complicationWith([rung(0, "A", 30, 1), rung(1, "B", 40, 3), rung(2, "C", 50, 10)], {
        savings: 0,
        balanced: 1,
        expensive: 2,
      }),
    );
    expect(bar.marks).toEqual([
      { key: "savings", title: "Savings cap", atPct: 33.33 },
      { key: "balanced", title: "Balanced cap", atPct: 66.67 },
      { key: "expensive", title: "Expensive cap", atPct: 100 },
    ]);
  });

  it("puts a cap that allows no rung at the left edge", () => {
    const bar = rungBar(
      complicationWith([rung(0, "A", 30, 6)], { savings: -1, balanced: -1, expensive: 0 }),
    );
    expect(bar.marks.find((m) => m.key === "savings")!.atPct).toBe(0);
  });

  it("gives an empty bar when the category has no rungs", () => {
    expect(rungBar(complicationWith([]))).toMatchObject({ segments: [], marks: [] });
  });

  it("gives each complication its bar and defaults the chips to Coding agent work", () => {
    expect(DEFAULT_RUNG_CATEGORY).toBe("aa_coding_agent");
    const view = ladderPlanView({
      aaAvailable: true,
      tiers: [],
      complications: [complicationWith([rung(0, "A", 30, 1)])],
    });
    expect(view.rungBars[0]).toMatchObject({ key: "aa_coding_agent", title: "Coding agent work" });
  });

  it("gives a different colour when a higher score on a cheaper model moves a model to another rung", () => {
    const before = complicationWith([
      rung(0, "Cheap", 33, 0.5),
      rung(1, "Mid", 40, 2),
      rung(2, "Upper", 50, 10),
      rung(3, "Top", 60, 20),
    ]);
    // Cheap now scores 45, so Mid (40 at $2) is no longer the best per dollar at its price and drops out.
    const after = complicationWith([
      rung(0, "Cheap", 45, 0.5),
      rung(1, "Upper", 50, 10),
      rung(2, "Top", 60, 20),
    ]);
    const hueBefore = rungBar(before).segments.find((s) => s.label === "Upper")!.hue;
    const hueAfter = rungBar(after).segments.find((s) => s.label === "Upper")!.hue;
    expect(hueBefore).toBe(90);
    expect(hueAfter).toBe(135);
  });
});
