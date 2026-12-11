import { describe, expect, it } from "vitest";
import { classifyImagePrompt, rankImageEngines, type AutoCandidate } from "./image-auto.js";

const sum = (engineId: string, over = {}) => ({
  engineId,
  category: "photo" as const,
  n: 4,
  seconds: 20,
  costUsd: 0,
  quality: 0.5 as number | null,
  ...over,
});
const cand = (id: string, over: Partial<AutoCandidate> = {}): AutoCandidate => ({
  id,
  health: "healthy",
  quotaOk: true,
  fitsHardware: true,
  priceUsd: null,
  ...over,
});

describe("classifyImagePrompt", () => {
  it.each([
    ["a photo of a mountain lake at dawn, 35mm", "photo"],
    ["flat vector logo for a coffee shop", "logo-vector"],
    ["a poster that says 'OPEN LATE' in bold letters", "text-in-image"],
    ["studio shot of a white sneaker", "product-architecture"],
    ["epic concept art of a floating city", "concept-art"],
    ["watercolor illustration of a fox", "illustration"],
    ["something nice", "other"],
  ])("%s -> %s", (prompt, expected) => {
    expect(classifyImagePrompt(prompt)).toBe(expected);
  });
});

describe("rankImageEngines", () => {
  const rows = [
    sum("fast", { seconds: 5, costUsd: 0, quality: 0.4 }),
    sum("good", { seconds: 40, costUsd: 0.06, quality: 0.9 }),
    sum("mid", { seconds: 15, costUsd: 0.02, quality: 0.6 }),
  ];
  const cands = [cand("fast"), cand("good"), cand("mid")];
  const order = (preset: "savings" | "balanced" | "balanced" | "expensive") =>
    rankImageEngines({ category: "photo", preset, candidates: cands, summaries: rows }).order.map(
      (o) => o.id,
    );

  it("changes the order with the preset", () => {
    expect(order("savings")[0]).toBe("fast");
    expect(order("expensive")[0]).toBe("good");
    // Balanced weighs speed and cost, so the quick, decent engine leads. The old Performance weights (quality-first)
    // went with the collapse to three tiers; Expensive is the quality-first preset now.
    expect(order("balanced")[0]).toBe("fast");
  });

  it("skips engines that are down, out of quota, or too big for the hardware, and says why", () => {
    const out = rankImageEngines({
      category: "photo",
      preset: "balanced",
      summaries: rows,
      candidates: [
        cand("fast", { health: "down" }),
        cand("good", { quotaOk: false }),
        cand("mid", { fitsHardware: false }),
      ],
    });
    expect(out.order).toEqual([]);
    expect(out.skipped.map((s) => s.reason)).toEqual([
      "engine is down",
      "out of quota or over its spend cap",
      "does not fit this computer's hardware",
    ]);
  });

  it("ranks measured engines before unmeasured ones and labels the unmeasured", () => {
    const out = rankImageEngines({
      category: "photo",
      preset: "expensive",
      summaries: [sum("mid", { quality: 0.1 })],
      candidates: [cand("new"), cand("mid")],
    });
    expect(out.order.map((o) => o.id)).toEqual(["mid", "new"]);
    expect(out.order[1]?.measured).toBe(false);
    expect(out.order[1]?.why).toMatch(/not measured yet/);
  });

  it("uses only the rows for this category", () => {
    const out = rankImageEngines({
      category: "logo-vector",
      preset: "expensive",
      summaries: [
        sum("a", { category: "logo-vector", quality: 0.2 }),
        sum("b", { category: "photo", quality: 1 }),
      ],
      candidates: [cand("a"), cand("b")],
    });
    expect(out.order[0]?.id).toBe("a");
    expect(out.order[1]?.measured).toBe(false);
  });

  it("explains the pick in one line", () => {
    const out = rankImageEngines({
      category: "photo",
      preset: "savings",
      summaries: rows,
      candidates: cands,
    });
    expect(out.order[0]?.why).toMatch(/fast.*photo/i);
  });

  it("returns an empty order and no crash when there are no candidates", () => {
    expect(
      rankImageEngines({ category: "photo", preset: "balanced", summaries: [], candidates: [] }),
    ).toEqual({ order: [], skipped: [] });
  });
});
