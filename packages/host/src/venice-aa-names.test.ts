import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAaTableCache } from "./aa-table.js";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { aaPriceOf, aaStaticScoreOf } from "./aa-tier.js";

// The AA prices and scores below come from a frozen copy of the snapshot's coding rows, so the daily refresh cannot
// move them. The live file is read only by the app.
const FROZEN_AA = fileURLToPath(new URL("../fixtures/aa-coding-snapshot.json", import.meta.url));
let savedSnapshotEnv: string | undefined;
beforeAll(() => {
  savedSnapshotEnv = process.env.IRIS_LADDER_SNAPSHOT;
  process.env.IRIS_LADDER_SNAPSHOT = FROZEN_AA;
  resetAaTableCache();
});
afterAll(() => {
  if (savedSnapshotEnv === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = savedSnapshotEnv;
  resetAaTableCache();
});

// Venice writes its ids with hyphens and a vendor prefix ("z-ai-glm-5-3"); AA writes names with spaces and a colon
// ("Z.ai: GLM 5.3"). These pairs are the same model, so they must resolve to one key.
describe("Venice ids resolve to the AA name of the same model", () => {
  it.each([
    ["venice/qwen-3-6-plus", "Qwen3.6 Plus"],
    ["venice/z-ai-glm-5-3", "Z.ai: GLM 5.3"],
    ["venice/openai-gpt-54", "OpenAI: GPT-5.4"],
    ["venice/claude-opus-5-5", "Anthropic: Claude Opus 5.5"],
    ["venice/deepseek-v4-1-flash-1017", "DeepSeek V4.1 Flash 1017"],
    ["venice/qwen-3-8-max", "Qwen: Qwen3.8 Max (0902)"],
    ["venice/google-gemma-4-31b-it", "Google: Gemma 4 31B"],
    ["venice/qwen3-vl-235b-a22b", "Qwen: Qwen3 VL 235B A22B Instruct"],
    ["venice/kimi-k3-1-pro-highspeed", "MoonshotAI: Kimi K3.1 Pro"],
    ["venice/xiaomi-mimo-v2-6-flash", "Xiaomi: MiMo-V2.6-Flash"],
    // These sat beyond the chart's 75-card cut, so they had no AA price or score until the full AA list was kept.
    ["venice/qwen-4-35b-a3b", "Qwen: Qwen4 35B A3B"],
    ["venice/openai-gpt-56-terra", "OpenAI: GPT-5.6 Terra"],
    ["venice/zai-org-glm-5-2", "Z.ai: GLM 5.2"],
    ["venice/llama-3.3-70b", "Meta: Llama 3.3 70B Instruct"],
  ])("%s and %s share one key", (venice, aa) => {
    expect(canonicalModelKey(venice)).toBe(canonicalModelKey(aa));
  });

  it("a Venice Qwen 3.8 Max gets the AA price and score of the dated AA build", () => {
    const model = { id: "pool:venice/qwen-3-8-max", label: "Venice · Qwen 3.8 Max" };
    expect(aaPriceOf(model)).toBe(6);
    expect(aaStaticScoreOf(model)).toBe(31.3);
  });

  it("a Venice Qwen 3.6 Plus gets the AA price and coding score", () => {
    const model = { id: "pool:venice/qwen-3-6-plus", label: "Venice · Qwen 3.6 Plus" };
    expect(aaPriceOf(model)).toBeDefined();
    expect(aaStaticScoreOf(model)).toBeDefined();
  });

  it("does not merge different models", () => {
    expect(canonicalModelKey("venice/qwen-3-6-plus")).not.toBe(
      canonicalModelKey("venice/qwen-3-6-27b"),
    );
    expect(canonicalModelKey("Anthropic: Claude Opus 5.5")).not.toBe(
      canonicalModelKey("Claude Sonnet 5.5"),
    );
  });
});
