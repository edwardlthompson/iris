import { describe, expect, it } from "vitest";
import { parseTokenUsage, sumTokenUsage } from "./usage.js";

describe("sumTokenUsage", () => {
  it("adds the usage of several messages together", () => {
    expect(
      sumTokenUsage([
        { inputTokens: 152, outputTokens: 4 },
        { inputTokens: 21, outputTokens: 3 },
      ]),
    ).toEqual({ inputTokens: 173, outputTokens: 7 });
  });

  it("gives nothing when no message reported usage", () => {
    expect(sumTokenUsage([])).toBeNull();
  });
});

describe("parseTokenUsage", () => {
  it("adds the cached input to the input, so the count covers everything the model read", () => {
    expect(
      parseTokenUsage({
        input_tokens: 2,
        cache_creation_input_tokens: 100,
        cache_read_input_tokens: 900,
        output_tokens: 50,
      }),
    ).toEqual({ inputTokens: 1002, outputTokens: 50, cacheReadTokens: 900, cacheWriteTokens: 100 });
  });

  it("counts a field that is missing as zero", () => {
    expect(parseTokenUsage({ output_tokens: 7 })).toEqual({ inputTokens: 0, outputTokens: 7 });
  });

  it("gives nothing when there is no usage, or it is empty or not an object", () => {
    expect(parseTokenUsage(undefined)).toBeNull();
    expect(parseTokenUsage("usage")).toBeNull();
    expect(parseTokenUsage({})).toBeNull();
    expect(parseTokenUsage({ input_tokens: 0, output_tokens: 0 })).toBeNull();
  });

  it("ignores values that are not numbers", () => {
    expect(parseTokenUsage({ input_tokens: "lots", output_tokens: 5 })).toEqual({
      inputTokens: 0,
      outputTokens: 5,
    });
  });
});
