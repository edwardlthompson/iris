import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { applyFunding, hostOnlyLabels, modelKey } from "../www/ladder-access.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, "../www", file), "utf8");

// A card as the overlay builds it: name, score, cost, and whether the benchmark frontier flagged it.
const card = (name: string, score: number, cost: number, frontier = false) => ({
  name,
  score,
  cost,
  vendor: "Test",
  band: "Performance",
  frontier,
});

// A host row as status carries it: remainingPct above zero means funded.
const host = (label: string, remainingPct: number, id = label) => ({ id, label, remainingPct });

describe("modelKey", () => {
  it("matches a benchmark name to the host label for the same model", () => {
    expect(modelKey("Anthropic: Claude Opus 5.5")).toBe(modelKey("Claude Opus 5.5"));
    expect(modelKey("OpenAI: GPT-6.2 Sol Pro")).toBe(modelKey("GPT-6.2 Sol Pro"));
  });

  it("drops the provider and effort words the host adds to a label", () => {
    expect(modelKey("Antigravity · Claude Opus 5.5 High")).toBe("claude opus 5 5");
    expect(modelKey("Antigravity · Claude Opus 5.5")).toBe("claude opus 5 5");
    expect(modelKey("Claude Opus 5.5 · xhigh")).toBe("claude opus 5 5");
  });

  it("handles a benchmark name with a host-style lowercase vendor colon", () => {
    expect(modelKey("Z.ai: GLM 5.3 FlashX")).toBe("glm 5 3 flashx");
  });

  it("keeps different models apart", () => {
    expect(modelKey("Claude Opus 5.5")).not.toBe(modelKey("Claude Sonnet 5.5"));
    expect(modelKey("Claude Opus 5.5")).not.toBe(modelKey("Claude Opus 4.5"));
  });
});

describe("applyFunding", () => {
  it("leaves funding unknown, and the full frontier in place, until the host reports its models", () => {
    const cards = [card("A", 50, 1, true), card("B", 70, 5, true)];
    const out = applyFunding(cards, []);
    expect(out.map((c) => c.funded)).toEqual([null, null]);
    expect(out.map((c) => c.frontier)).toEqual([true, true]);
    expect(out.map((c) => c.fullFrontier)).toEqual([true, true]);
  });

  it("marks a card funded only when its host row has quota left", () => {
    const cards = [
      card("Anthropic: Claude Opus 5.5", 72, 20),
      card("Anthropic: Claude Sonnet 5.5", 70, 10),
    ];
    const out = applyFunding(cards, [host("Claude Opus 5.5", 0), host("Claude Sonnet 5.5", 40)]);
    expect(out.map((c) => c.funded)).toEqual([false, true]);
  });

  it("counts a model funded when any of its legs has quota, even if another leg is empty", () => {
    const cards = [card("Anthropic: Claude Opus 5.5", 72, 20)];
    const out = applyFunding(cards, [
      host("Claude Opus 5.5", 0, "claude:opus-5.5"),
      host("Antigravity · Claude Opus 5.5 High", 25, "ag:claude-opus-5.5:high"),
    ]);
    expect(out[0].funded).toBe(true);
  });

  it("recomputes the frontier over funded cards only, so an unfunded top model no longer shows the line", () => {
    // The unfunded model is the best and cheapest. Without funding it, the funded line starts at the next-best one.
    const cards = [
      card("Unfunded Best", 90, 2, true),
      card("Funded Mid", 60, 4, false),
      card("Funded Low", 40, 1, true),
      card("Funded Top", 70, 10, false),
    ];
    const out = applyFunding(cards, [
      host("Funded Mid", 10),
      host("Funded Low", 10),
      host("Funded Top", 10),
    ]);
    const flagged = out
      .filter((c) => c.frontier)
      .map((c) => c.name)
      .sort();
    expect(flagged).toEqual(["Funded Low", "Funded Mid", "Funded Top"]);
    // The unfunded best keeps its place on the full frontier, so the drop-off stays visible.
    expect(out[0].fullFrontier).toBe(true);
    expect(out[0].frontier).toBe(false);
  });

  it("keeps the card order and every field", () => {
    const cards = [card("Funded", 50, 1), card("Other", 40, 2)];
    const out = applyFunding(cards, [host("Funded", 5)]);
    expect(out.map((c) => c.name)).toEqual(["Funded", "Other"]);
    expect(out[1]).toMatchObject({ vendor: "Test", band: "Performance", score: 40, cost: 2 });
  });
});

describe("hostOnlyLabels", () => {
  it("names the host models that have no benchmark card, funded or not", () => {
    const cards = [card("Anthropic: Claude Opus 5.5", 72, 20)];
    const labels = hostOnlyLabels(cards, [
      host("Claude Opus 5.5", 0),
      host("Venice · Some Model", 60),
      host("Venice · Some Model", 60, "pool:x"),
    ]);
    expect(labels).toEqual(["Venice · Some Model"]);
  });

  it("returns nothing before the host reports", () => {
    expect(hostOnlyLabels([card("A", 1, 1)], [])).toEqual([]);
  });
});

describe("the overlay wiring", () => {
  it("reads the host's model list and shows funding in the chart and the detail", () => {
    const view = read("ladder-view.js");
    expect(view).toContain("getHostModels");
    expect(view).toContain("applyFunding(cards, getHostModels())");
    expect(view).toContain("lfrontFull");
    expect(view).toContain('["Funding",');
  });

  it("boot.js hands the host's models to the overlay", () => {
    expect(read("boot.js")).toMatch(/getHostModels:\s*\(\)\s*=>\s*models/);
  });
});
