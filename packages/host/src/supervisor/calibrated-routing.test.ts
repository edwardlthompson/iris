import { describe, expect, it } from "vitest";
import { canonicalModelKey } from "../benchmark-ladder.js";
import { codingFloorApplies, isEditRun } from "../pool-guard-intent.js";
import { routePrompt } from "../route-prompt.js";
import { smartTriagePrompt } from "../smart-triage.js";
import { SystemOneClient } from "./systemone.js";
import { computeSafetyRungShift } from "./triage-systemone.js";

describe("SystemOne calibrated multi-question routing (#98)", () => {
  const aaLadders = {
    aa_coding_agent: {
      [canonicalModelKey("deepseek-v4-1-flash")]: 41,
      [canonicalModelKey("qwen-3-6-plus")]: 49,
      [canonicalModelKey("claude-sonnet-5-5")]: 55,
      [canonicalModelKey("grok-4.7")]: 58,
    },
  };

  const quota = {
    cursorLeft: 90,
    groups: {},
    claudeOn: true,
    antiOn: false,
    grokOn: true,
    poolOn: true,
    poolModels: ["venice/deepseek-v4-1-flash", "venice/qwen-3-6-plus", "venice/claude-sonnet-5-5"],
  };

  it("shifts +1 safety rung when category confidence < 0.60 or needs_deep_reasoning >= 0.70, while respecting budget cap", () => {
    expect(computeSafetyRungShift({ confidence: 0.85, needsDeepReasoningProb: 0.2 })).toBe(0);
    expect(computeSafetyRungShift({ confidence: 0.54, needsDeepReasoningProb: 0.2 })).toBe(1);
    expect(computeSafetyRungShift({ confidence: 0.88, needsDeepReasoningProb: 0.74 })).toBe(1);

    const confidentRoute = routePrompt({
      text: "Update the button label",
      preset: "auto",
      quota,
      aaLadders,
      triage: {
        category: "aa_coding_agent",
        complexity: 20,
        difficulty: 2,
        confidence: 0.92,
        needsDeepReasoningProb: 0.15,
      },
    });

    const uncertainRoute = routePrompt({
      text: "Update the button label",
      preset: "auto",
      quota,
      aaLadders,
      triage: {
        category: "aa_coding_agent",
        complexity: 20,
        difficulty: 2,
        confidence: 0.48,
        needsDeepReasoningProb: 0.15,
      },
    });

    expect(uncertainRoute.rungIndex!).toBe(
      Math.min((confidentRoute.rungs?.length ?? 1) - 1, confidentRoute.rungIndex! + 1),
    );
  });

  it("evaluates all 4 routing questions in one SystemOne batch inside smartTriagePrompt", async () => {
    const client = new SystemOneClient({
      apiKey: "jev-key",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            answers: {
              category: { value: "aa_frontiercode", confidence: 0.55 },
              complexity: { value: 68, confidence: 0.82 },
              needs_deep_reasoning: { probability: 0.81 },
              is_edit_run: { probability: 0.93 },
            },
          }),
          { status: 200 },
        )) as typeof fetch,
    });

    const triage = await smartTriagePrompt({
      text: "Fix subtle lock contention in supervisor restore points across Windows and Linux",
      systemOne: client,
    });
    expect(triage.category).toBe("aa_frontiercode");
    expect(triage.complexity).toBe(68);
    expect(triage.safetyRungShift).toBe(1);
    expect(triage.isEditProb).toBe(0.93);
    expect(triage.usedLlm).toBe(true);
  });

  it("calibrated isEditProb overrides brittle EDIT_VERB false positives and false negatives", () => {
    // Prose question containing "make" / "build" should NOT be treated as an edit when calibratedProb < 0.35
    expect(isEditRun("Explain how make build works in detail", 0.12)).toBe(false);
    // Bug report without classic edit verb IS treated as an edit when calibratedProb >= 0.55
    expect(isEditRun("Usage meters vanished after the Windows upgrade", 0.84)).toBe(true);
    expect(codingFloorApplies("STEP A: " + "x".repeat(50), 0.85)).toBe(true);
    expect(codingFloorApplies("STEP A: " + "x".repeat(50), 0.1)).toBe(false);
  });
});
