import { describe, expect, it } from "vitest";
import {
  LLM_BENCHMARK_CATEGORIES,
  classifyPromptCategory,
  entriesFromExport,
  fetchLlmBenchmarkCategory,
  normalizeBenchmarkRow,
} from "./llmbenchmark.js";
import { routePrompt } from "./route-prompt.js";

describe("llmbenchmark", () => {
  it("supports all seven required categories", () => {
    expect(LLM_BENCHMARK_CATEGORIES).toEqual([
      "overall",
      "coding",
      "agentic",
      "reasoning",
      "math",
      "knowledge",
      "design",
    ]);
  });

  it("parses LLMBenchmark.ai /v1/export dataset by category", () => {
    const dataset = {
      generatedAt: "2026-12-01T18:27:15.182Z",
      models: [
        {
          id: "anthropic/claude-opus-5",
          name: "Claude Opus 5",
          provider: "anthropic",
          contextLength: 200000,
          pricing: { outputPerM: 15 },
        },
        {
          id: "deepseek/deepseek-v4",
          name: "DeepSeek V4",
          provider: "deepseek",
          contextLength: 128000,
          huggingFaceId: "deepseek/v4",
          pricing: { outputPerM: 1.2 },
        },
      ],
      scores: [
        {
          modelId: "anthropic/claude-opus-5",
          metric: "swebench_resolved",
          value: 0.78,
          unit: "ratio",
        },
        {
          modelId: "deepseek/deepseek-v4",
          metric: "swebench_resolved",
          value: 0.72,
          unit: "ratio",
        },
        {
          modelId: "deepseek/deepseek-v4",
          metric: "matharena_expected_performance",
          value: 0.91,
          unit: "ratio",
        },
        {
          modelId: "anthropic/claude-opus-5",
          metric: "matharena_expected_performance",
          value: 0.82,
          unit: "ratio",
        },
      ],
    };
    const coding = entriesFromExport(dataset, "coding");
    expect(coding.data_date).toBe("2026-12-01");
    expect(coding.entries[0]?.model).toBe("Claude Opus 5");
    expect(coding.entries[0]?.score).toBe(78);

    const math = entriesFromExport(dataset, "math");
    expect(math.entries[0]?.model).toBe("DeepSeek V4");
    expect(math.entries[0]?.score).toBe(91);
    expect(math.entries[0]?.open_weights).toBe(true);
  });

  it("classifies prompts into specialty benchmark categories", () => {
    expect(classifyPromptCategory("Fix the responsive CSS layout and theme")).toBe("design");
    expect(classifyPromptCategory("Prove this integral equation")).toBe("math");
    expect(classifyPromptCategory("Refactor the TypeScript API function")).toBe("coding");
    expect(classifyPromptCategory("Run the multi-step agent workflow")).toBe("agentic");
  });

  it("orders routePrompt picks by AA category scores, not LLMBenchmark scores", () => {
    // A deepest prompt (a proof, as Stage 1 marks it) is the one that reaches the dearest rung, Opus here.
    // The same AA ladder answers for every category, so the prompt's classifier cannot change the pick.
    const aa = { "claude haiku 5 5": 60, "claude opus 5 5": 94 };
    const route = routePrompt({
      text: "Prove this calculus theorem",
      preset: "expensive",
      triage: { category: "aa_math", difficulty: 5, deepest: true },
      aaLadders: {
        aa_coding_agent: aa,
        aa_terminal_bench: aa,
        aa_frontiercode: aa,
        aa_reasoning: aa,
        aa_math: aa,
        aa_knowledge: aa,
        aa_agentic: aa,
        design: aa,
      },
    });
    expect(route.category).toBe("math");
    expect(route.pick.label).toBe("Claude Opus 5.5");
  });

  it("normalizes and ranks rows from flat leaderboard fixtures", async () => {
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data_date: "2026-12-01",
          models: [
            {
              model: "Model A",
              provider: "Alpha",
              score: 71.2,
              price_out_per_m: 10,
              context: 128000,
              open_weights: false,
            },
            {
              model: "Model B",
              provider: "Beta",
              score: 84.5,
              price_out_per_m: 2.5,
              context: 200000,
              open_weights: true,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const res = await fetchLlmBenchmarkCategory("coding", mockFetch as unknown as typeof fetch);
    expect(res.data_date).toBe("2026-12-01");
    expect(res.entries[0]?.model).toBe("Model B");
    expect(res.entries[0]?.rank).toBe(1);
  });

  it("handles missing optional fields gracefully", () => {
    const row = normalizeBenchmarkRow({ name: "Minimal" }, "design", "2026-12-01", 0);
    expect(row.provider).toBe("Unknown");
    expect(row.price_out_per_m).toBeNull();
  });
});
