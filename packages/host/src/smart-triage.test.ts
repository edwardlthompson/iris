import { describe, expect, it } from "vitest";
import { smartTriagePrompt } from "./smart-triage.js";
import { routePrompt } from "./route-prompt.js";
import { buildAaCategoryLadders } from "./benchmark-ladder.js";

describe("smart-triage (2-step routing)", () => {
  it("uses the fast triage LLM to classify, pick tier, and rewrite the prompt", async () => {
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  category: "aa_terminal_bench",
                  tier: "savings",
                  rewrittenPrompt:
                    "Stage modified files, commit with a conventional message, push to main, and create the release.",
                  reason: "Routine git commit/push/release task fits Savings + Terminal-Bench.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const triage = await smartTriagePrompt({
      text: "Commit, push, and release.",
      apiKey: "vn_test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(triage.usedLlm).toBe(true);
    expect(triage.category).toBe("aa_terminal_bench");
    expect(triage.tier).toBe("savings");
    expect(triage.rewrittenPrompt).toContain("conventional message");
  });

  it("never escalates a Balanced prompt to Max (Claude Fable 5.2)", () => {
    const aaLadders = buildAaCategoryLadders({
      models: [
        { id: "anthropic/claude-fable-5.2", name: "Claude Fable 5.2" },
        { id: "anthropic/claude-sonnet-5.5", name: "Claude Sonnet 5.5" },
      ],
      scores: [
        {
          modelId: "anthropic/claude-fable-5.2",
          source: "aa-api",
          metric: "aa_frontiercode_2",
          value: 0.7,
          unit: "ratio",
        },
        {
          modelId: "anthropic/claude-sonnet-5.5",
          source: "aa-api",
          metric: "aa_frontiercode_2",
          value: 0.55,
          unit: "ratio",
        },
      ],
    });
    const routed = routePrompt({
      text: "Commit, push, and release.",
      preset: "auto",
      triage: { category: "aa_coding_agent", tier: "balanced" },
      aaLadders,
    });
    // Must stay within Balanced (never pick Max-tier Claude Fable 5.2)
    expect(routed.pick.level).not.toBe("max");
    expect(routed.pick.label).not.toContain("Fable");
  });

  it("falls back cleanly to local classifier when no key is available", async () => {
    const triage = await smartTriagePrompt({ text: "Prove this calculus integral", apiKey: "" });
    expect(triage.usedLlm).toBe(false);
    expect(triage.category).toBe("aa_math");
    expect(triage.rewrittenPrompt).toBe("Prove this calculus integral");
  });
});
