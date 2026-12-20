import { describe, expect, it } from "vitest";
import {
  buildAaCategoryLadders,
  buildMultiSourceLadder,
  canonicalModelKey,
  classifyPromptForAA,
  sortMultiSourceLadder,
} from "./benchmark-ladder.js";
import { routePrompt } from "./route-prompt.js";

describe("benchmark-ladder", () => {
  const fixture = {
    generatedAt: "2026-12-02T00:00:00Z",
    models: [
      {
        id: "anthropic/claude-opus-5",
        name: "Claude Opus 5",
        provider: "anthropic",
        pricing: { outputPerM: 15 },
      },
      {
        id: "google/gemini-4-neon",
        name: "Gemini 4 Neon",
        provider: "google",
        pricing: { outputPerM: 4 },
      },
      {
        id: "deepseek/deepseek-v4",
        name: "DeepSeek V4",
        provider: "deepseek",
        pricing: { outputPerM: 1 },
      },
      { id: "openai/gpt-5-6", name: "GPT-5.6", provider: "openai", pricing: { outputPerM: 8 } },
    ],
    scores: [
      // AA components
      {
        modelId: "anthropic/claude-opus-5",
        source: "aa-api",
        metric: "aa_frontiercode_2",
        value: 0.49,
        unit: "ratio",
        observedAt: "2026-12-01",
        sourceUrl: "https://artificialanalysis.ai",
      },
      {
        modelId: "anthropic/claude-opus-5",
        source: "aa-api",
        metric: "aa_terminal_bench_4",
        value: 0.67,
        unit: "ratio",
        observedAt: "2026-12-01",
        sourceUrl: "https://artificialanalysis.ai",
      },
      {
        modelId: "openai/gpt-5-6",
        source: "aa-api",
        metric: "aa_frontiercode_2",
        value: 0.45,
        unit: "ratio",
        observedAt: "2026-12-01",
        sourceUrl: "https://artificialanalysis.ai",
      },
      {
        modelId: "openai/gpt-5-6",
        source: "aa-api",
        metric: "aa_terminal_bench_4",
        value: 0.61,
        unit: "ratio",
        observedAt: "2026-12-01",
        sourceUrl: "https://artificialanalysis.ai",
      },
      {
        modelId: "deepseek/deepseek-v4",
        source: "aa-api",
        metric: "aa_frontiercode_2",
        value: 0.44,
        unit: "ratio",
        observedAt: "2026-12-01",
        sourceUrl: "https://artificialanalysis.ai",
      },
      {
        modelId: "google/gemini-4-neon",
        source: "aa-api",
        metric: "aa_frontiercode_2",
        value: 0.4,
        unit: "ratio",
        observedAt: "2026-12-01",
        sourceUrl: "https://artificialanalysis.ai",
      },
      // CursorBench (intentionally disagrees with AA order to test disagreement indicator)
      {
        modelId: "google/gemini-4-neon",
        source: "cursorbench",
        metric: "cursorbench_4_0_score",
        value: 0.654,
        unit: "ratio",
        setting: "xhigh",
        observedAt: "2026-12-01",
        sourceUrl: "https://cursor.com/cursorbench",
      },
      {
        modelId: "google/gemini-4-neon",
        source: "cursorbench",
        metric: "cursorbench_4_0_score",
        value: 0.637,
        unit: "ratio",
        setting: "high",
        observedAt: "2026-12-01",
        sourceUrl: "https://cursor.com/cursorbench",
      },
      {
        modelId: "anthropic/claude-opus-5",
        source: "cursorbench",
        metric: "cursorbench_4_0_score",
        value: 0.58,
        unit: "ratio",
        setting: "max",
        observedAt: "2026-12-01",
        sourceUrl: "https://cursor.com/cursorbench",
      },
      {
        modelId: "deepseek/deepseek-v4",
        source: "cursorbench",
        metric: "cursorbench_4_0_score",
        value: 0.47,
        unit: "ratio",
        setting: "max",
        observedAt: "2026-12-01",
        sourceUrl: "https://cursor.com/cursorbench",
      },
      {
        modelId: "openai/gpt-5-6",
        source: "cursorbench",
        metric: "cursorbench_4_0_score",
        value: 0.41,
        unit: "ratio",
        setting: "max",
        observedAt: "2026-12-01",
        sourceUrl: "https://cursor.com/cursorbench",
      },
    ],
  };

  it("ranks by AA Coding Agent Index by default and preserves effort levels + provenance", () => {
    const rows = buildMultiSourceLadder(fixture);
    expect(rows[0]!.model).toBe("Claude Opus 5");
    expect(rows[0]!.aaCodingAgent).toBe(58);
    expect(rows[0]!.aaFrontierCode?.sourceUrl).toBe("https://artificialanalysis.ai");
    // Missing secondary sources stay null (never invented)
    expect(rows[0]!.sweBench).toBeNull();
    // Multiple effort levels preserved for CursorBench
    const neon = rows.find((r) => r.model === "Gemini 4 Neon")!;
    expect(neon.cursorBench).toHaveLength(2);
    expect(neon.cursorBench[0]!.effort).toBe("xhigh");
    expect(neon.cursorBench[0]!.version).toBe("4.0");
  });

  it("surfaces rank disagreement when AA rank and CursorBench rank diverge by >= 3", () => {
    const rows = buildMultiSourceLadder(fixture);
    const neon = rows.find((r) => r.model === "Gemini 4 Neon")!;
    expect(neon.aaRank).toBe(4);
    expect(neon.cursorBenchRank).toBe(1);
    expect(neon.disagreement).toEqual({ aaRank: 4, cbRank: 1, delta: 3 });
  });

  it("lets users override sorting by CursorBench or cost", () => {
    const rows = buildMultiSourceLadder(fixture);
    sortMultiSourceLadder(rows, "cursorbench");
    expect(rows[0]!.model).toBe("Gemini 4 Neon");
    sortMultiSourceLadder(rows, "cost");
    expect(rows[0]!.model).toBe("DeepSeek V4");
  });

  it("classifies prompts accurately across AA categories using weighted signals", () => {
    expect(
      classifyPromptForAA("Prove this integral theorem and eigenvalue matrix equation").category,
    ).toBe("aa_math");
    expect(
      classifyPromptForAA("Debug the powershell daemon port 8787 and gradle install in terminal")
        .category,
    ).toBe("aa_terminal_bench");
    expect(
      classifyPromptForAA("Do deep reasoning on the architecture tradeoffs and root cause")
        .category,
    ).toBe("aa_reasoning");
    expect(
      classifyPromptForAA("Fix the failing TypeScript test and refactor the codebase").category,
    ).toBe("aa_coding_agent");
    expect(
      classifyPromptForAA(
        "Improve the CSS layout, color palette, chart styling and responsive theme",
      ).category,
    ).toBe("design");
    expect(canonicalModelKey("Anthropic: Claude Opus 5.5 · high")).toBe("claude opus 5 5");
  });

  it("routes prompts to the highest-scoring funded model on the AA ladder for that category", () => {
    const aaLadders = buildAaCategoryLadders({
      models: [
        { id: "anthropic/claude-opus-5.5", name: "Anthropic: Claude Opus 5.5" },
        { id: "anthropic/claude-haiku-5.5", name: "Anthropic: Claude Haiku 5.5" },
      ],
      scores: [
        {
          modelId: "anthropic/claude-opus-5.5",
          source: "aa-api",
          metric: "aa_aime_2025",
          value: 0.96,
          unit: "ratio",
        },
        {
          modelId: "anthropic/claude-haiku-5.5",
          source: "aa-api",
          metric: "aa_aime_2025",
          value: 0.62,
          unit: "ratio",
        },
      ],
    });
    const routed = routePrompt({
      text: "Prove this calculus theorem and solve the integral equation",
      // AA prices Opus 5.5 at $20/M, the Expensive band. Only a deepest prompt (a proof, as Stage 1 marks it) reaches
      // the dearest rung, so the route is told it is deepest.
      preset: "expensive",
      aaLadders,
      triage: { category: "aa_math", difficulty: 5, deepest: true },
    });
    expect(routed.aaCategory).toBe("aa_math");
    expect(routed.pick.label).toBe("Claude Opus 5.5");
    expect(routed.note).toContain("AA aa_math (96%)");
  });
});
