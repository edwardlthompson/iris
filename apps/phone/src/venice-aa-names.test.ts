import { describe, expect, it } from "vitest";
import { applyFunding, modelKey } from "../www/ladder-access.js";

describe("Venice pool names fund the AA cards", () => {
  it("a funded venice/qwen-3-6-plus marks the AA Qwen3.6 Plus card funded", () => {
    expect(modelKey("venice/qwen-3-6-plus")).toBe(modelKey("Qwen3.6 Plus"));
    const cards = [
      { name: "Qwen3.6 Plus", cost: 1.95, score: 43.9, vendor: "Qwen" },
      { name: "Claude Opus 5.5", cost: 20, score: 53.2, vendor: "Anthropic" },
    ];
    const out = applyFunding(cards, [
      { id: "venice/qwen-3-6-plus", label: "Venice · Qwen 3.6 Plus", remainingPct: 80 },
    ]);
    expect(out[0].funded).toBe(true);
    expect(out[1].funded).toBe(false);
  });

  it("Venice hyphenated vendor ids meet the AA names", () => {
    expect(modelKey("venice/z-ai-glm-5-3")).toBe(modelKey("Z.ai: GLM 5.3"));
    expect(modelKey("venice/openai-gpt-54")).toBe(modelKey("OpenAI: GPT-5.4"));
  });

  it.each([
    ["venice/qwen-3-8-max", "Qwen: Qwen3.8 Max (0902)"],
    ["venice/google-gemma-4-31b-it", "Google: Gemma 4 31B"],
    ["venice/qwen3-vl-235b-a22b", "Qwen: Qwen3 VL 235B A22B Instruct"],
    ["venice/kimi-k3-1-pro-highspeed", "MoonshotAI: Kimi K3.1 Pro"],
    ["venice/xiaomi-mimo-v2-6-flash", "Xiaomi: MiMo-V2.6-Flash"],
  ])("%s funds the AA card %s", (venice, aa) => {
    expect(modelKey(venice)).toBe(modelKey(aa));
  });

  it("keeps separate AA models apart when the variant words are stripped", () => {
    expect(modelKey("GLM 5 Turbo")).not.toBe(modelKey("GLM 5"));
    expect(modelKey("Gemini 3 Flash Preview")).not.toBe(modelKey("Gemini 3 Flash"));
  });
});
