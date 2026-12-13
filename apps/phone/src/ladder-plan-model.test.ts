import { describe, expect, it } from "vitest";
import { LEG_NAMES, ladderPlanView, scoreText } from "../www/ladder-plan-model.js";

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
      label: "Claude Haiku 5.5",
      leg: "Claude Code",
      score: "AA 48%",
    });
  });

  it("marks unscored models plainly and maps the leg to its name", () => {
    const row = ladderPlanView(plan).tiers[0]!.rows[1]!;
    expect(row).toEqual({ label: "DeepSeek V4.1 Flash", leg: "Venice pool", score: "no AA score" });
  });

  it("lists each complication type under its own title", () => {
    const view = ladderPlanView(plan);
    expect(view.complications).toEqual([
      {
        key: "aa_math",
        title: "Math and proofs",
        rows: [{ label: "Claude Fable 5.2", leg: "Claude Code", score: "AA 70%" }],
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

describe("scoreText and LEG_NAMES", () => {
  it("shows a score as AA percent, and an unlisted model as no AA score", () => {
    expect(scoreText(61)).toBe("AA 61%");
    expect(scoreText(null)).toBe("no AA score");
  });

  it("names every leg the host can route to", () => {
    expect(Object.keys(LEG_NAMES).sort()).toEqual(
      ["antigravity", "claude", "cursor", "grok", "pool"].sort(),
    );
  });
});
