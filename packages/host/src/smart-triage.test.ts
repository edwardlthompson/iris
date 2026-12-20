import { describe, expect, it } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import {
  pickBenchmarkTriageModel,
  smartTriagePrompt,
  TRIAGE_REWRITE_MAX_INPUT_CHARS,
} from "./smart-triage.js";
import { routePrompt } from "./route-prompt.js";
import { buildAaCategoryLadders } from "./benchmark-ladder.js";

/** A fetch that answers like the triage model: a standard coding change with a short rewrite. */
function triageFetchWithShortRewrite(): typeof fetch {
  const mock = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                category: "aa_coding_agent",
                difficulty: 2,
                deepest: false,
                rewrittenPrompt: "Make two Kotlin changes and run the tests.",
                reason: "A standard coding change.",
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  return mock as unknown as typeof fetch;
}

describe("smart-triage rewrite cap", () => {
  it("keeps the user's own long prompt: a 512-token rewrite would drop its commands and counts", async () => {
    const longPrompt =
      "Round 10F3: change two Kotlin files. " +
      "Run .\\gradlew.bat --offline :composeApp:test and quote the XML counts. ".repeat(
        Math.ceil(TRIAGE_REWRITE_MAX_INPUT_CHARS / 40),
      );
    expect(longPrompt.length).toBeGreaterThan(TRIAGE_REWRITE_MAX_INPUT_CHARS);
    const triage = await smartTriagePrompt({
      text: longPrompt,
      apiKey: "vn_test",
      fetchImpl: triageFetchWithShortRewrite(),
    });
    expect(triage.usedLlm).toBe(true);
    // The triage still sets the category and the difficulty ...
    expect(triage.category).toBe("aa_coding_agent");
    expect(triage.difficulty).toBe(2);
    // ... but the agent gets the user's text, not the short rewrite.
    expect(triage.rewrittenPrompt).toBe(longPrompt);
  });

  it("still uses the rewrite for a prompt at or under the limit", async () => {
    const shortPrompt = "x".repeat(TRIAGE_REWRITE_MAX_INPUT_CHARS);
    const triage = await smartTriagePrompt({
      text: shortPrompt,
      apiKey: "vn_test",
      fetchImpl: triageFetchWithShortRewrite(),
    });
    expect(triage.usedLlm).toBe(true);
    expect(triage.rewrittenPrompt).toBe("Make two Kotlin changes and run the tests.");
  });
});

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
                  difficulty: 1,
                  deepest: false,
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
    expect(triage.difficulty).toBe(1);
    expect(triage.deepest).toBe(false);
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

  it("includes Turbo YOLO execution framing when turbo is true", async () => {
    let seenSystem = "";
    const mockFetch = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}")) as {
        messages?: Array<{ content?: string }>;
      };
      seenSystem = body.messages?.[0]?.content || "";
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  category: "aa_coding_agent",
                  difficulty: 3,
                  rewrittenPrompt: "Locate and fix the gallery image loader bug and run checks.",
                  reason: "Bug fix in coding agent.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    const triage = await smartTriagePrompt({
      text: "Images in the gallery are not loading when clicked.",
      apiKey: "vn_test",
      turbo: true,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(triage.usedLlm).toBe(true);
    expect(seenSystem).toContain("Turbo (YOLO)");
  });

  it("asks for a difficulty 1-5 and a deepest flag, not a tier", async () => {
    let seenSystem = "";
    const mockFetch = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}")) as {
        messages?: Array<{ content?: string }>;
      };
      seenSystem = body.messages?.[0]?.content || "";
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  category: "aa_math",
                  difficulty: 5,
                  deepest: true,
                  rewrittenPrompt: "Prove the bound.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    const triage = await smartTriagePrompt({
      text: "Prove this bound for the sequence of partial sums.",
      apiKey: "vn_test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(seenSystem).toContain('"difficulty"');
    expect(seenSystem).not.toContain('one of ["savings"');
    expect(triage).toMatchObject({ difficulty: 5, deepest: true, tier: "expensive" });
  });

  it("maps a difficulty of 4 to Expensive without making it the dearest rung", async () => {
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  category: "aa_reasoning",
                  difficulty: 4,
                  deepest: false,
                  rewrittenPrompt: "Explain the design.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    const triage = await smartTriagePrompt({
      text: "Explain the trade-offs of this distributed design.",
      apiKey: "vn_test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(triage).toMatchObject({ difficulty: 4, deepest: false, tier: "expensive" });
  });

  it("picks the cheapest flash triage model that scores at least 25", () => {
    const ladder = {
      aa_coding_agent: {
        [canonicalModelKey("venice/gemini-3-8-flash")]: 42,
        [canonicalModelKey("venice/deepseek-v4-1-flash")]: 20,
        [canonicalModelKey("venice/openai-gpt-4o-mini-2024-07-18")]: 25,
      },
    };
    const model = pickBenchmarkTriageModel(ladder, [
      "venice/gemini-3-8-flash",
      "venice/deepseek-v4-1-flash",
      "venice/openai-gpt-4o-mini-2024-07-18",
    ]);
    // Deepseek is the cheapest but scores under 25, so the next cheapest that qualifies is picked.
    expect(model).toBe("gemini-3-8-flash");
  });

  it("picks the highest AA-benchmarked triage model and floors coding tasks to balanced", async () => {
    const model = pickBenchmarkTriageModel(
      {
        aa_coding_agent: {
          [canonicalModelKey("venice/gemini-3-8-flash")]: 42,
          [canonicalModelKey("venice/deepseek-v4-1-flash")]: 58,
          [canonicalModelKey("venice/openai-gpt-4o-mini-2024-07-18")]: 25,
        },
      },
      [
        "venice/gemini-3-8-flash",
        "venice/deepseek-v4-1-flash",
        "venice/openai-gpt-4o-mini-2024-07-18",
      ],
    );
    expect(model).toBe("deepseek-v4-1-flash");

    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  category: "aa_coding_agent",
                  difficulty: 1,
                  rewrittenPrompt: "Fix the gallery image loader bug across phone and host.",
                  reason: "Bug fix.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    const triage = await smartTriagePrompt({
      text: "Fix the gallery image loader bug across phone and host.",
      apiKey: "vn_test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    // A coding task of 30+ characters is floored to difficulty 2, which is Balanced.
    expect(triage).toMatchObject({ difficulty: 2, tier: "balanced" });
  });
});
