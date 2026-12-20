import { describe, expect, it } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { routePrompt, type QuotaInput } from "./route-prompt.js";

// The owner's savings rule: the free local model (Ollama) is rung 0, the cheapest. A simple prompt or an easy edit
// stays on it, and only work that asks for depth moves up to a paid rung.
const QUOTA = {
  cursorLeft: null,
  groups: {},
  claudeOn: false,
  antiOn: false,
  grokOn: false,
  poolOn: true,
  poolLeft: null,
  poolModel: null,
  poolModels: ["venice/google-gemma-4-31b-it"],
  ollamaModels: ["qwen3.5:27b"],
  ollamaAvailableModels: [],
} as unknown as QuotaInput;

// The local model is scored by its AA name ("Qwen: Qwen3.5-27B" in the phone snapshot), the paid model by its label.
const AA_CODING = {
  aa_coding_agent: {
    [canonicalModelKey("Qwen: Qwen3.5-27B")]: 32.2,
    [canonicalModelKey("Venice · google-gemma-4-31b-it")]: 33.3,
  },
};

const DISABLED = ["balanced", "expensive"] as const;

describe("the free local model is rung 0", () => {
  it("a simple prompt (difficulty 1) picks the free local model, and it is the cheapest rung", () => {
    const r = routePrompt({
      text: "What is 2 plus 2? Answer with just the number.",
      preset: "auto",
      quota: QUOTA,
      aaLadders: AA_CODING,
      disabledTiers: DISABLED,
      triage: { difficulty: 1, tier: "free" },
    });
    expect(r.rungs?.[0]?.leg).toBe("ollama");
    expect(r.rungIndex).toBe(0);
    expect(r.pick.leg).toBe("ollama");
  });

  it("an easy edit (difficulty 2) also stays on the free local model", () => {
    const r = routePrompt({
      text: "Rename the variable count to total in src/utils.ts.",
      preset: "auto",
      quota: QUOTA,
      aaLadders: AA_CODING,
      disabledTiers: DISABLED,
      triage: { difficulty: 2, tier: "free" },
    });
    expect(r.pick.leg).toBe("ollama");
    expect(r.rungIndex).toBe(0);
  });

  it("work that asks for depth moves up to the paid rung", () => {
    const r = routePrompt({
      text: "Work through the whole pool router in depth and explain every change.",
      preset: "auto",
      quota: QUOTA,
      aaLadders: AA_CODING,
      disabledTiers: DISABLED,
      asksForDepth: true,
      triage: { difficulty: 5, tier: "expensive" },
    });
    expect(r.pick.leg).toBe("pool");
    expect(r.rungIndex).toBe(1);
  });
});
