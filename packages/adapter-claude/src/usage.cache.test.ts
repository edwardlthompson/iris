import { describe, expect, it } from "vitest";
import { parseTokenUsage, sumTokenUsage } from "./usage.js";

describe("adapter-claude token usage cache/reasoning fields (A-055)", () => {
  it("preserves cacheReadTokens, cacheWriteTokens, and reasoningTokens", () => {
    const u1 = parseTokenUsage({
      input_tokens: 100,
      output_tokens: 50,
      cache_read_input_tokens: 400,
      cache_creation_input_tokens: 80,
      completion_tokens_details: { reasoning_tokens: 25 },
    });
    expect(u1).toEqual({
      inputTokens: 580,
      outputTokens: 50,
      cacheReadTokens: 400,
      cacheWriteTokens: 80,
      reasoningTokens: 25,
    });
    const summed = sumTokenUsage([
      u1!,
      { inputTokens: 10, outputTokens: 5, cacheReadTokens: 20, reasoningTokens: 5 },
    ]);
    expect(summed).toMatchObject({
      inputTokens: 590,
      outputTokens: 55,
      cacheReadTokens: 420,
      cacheWriteTokens: 80,
      reasoningTokens: 30,
    });
  });
});
