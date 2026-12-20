import { describe, expect, it } from "vitest";
import { legContextPct, rememberLegContext } from "./cli-leg-context.js";

describe("the context window of a command-line leg", () => {
  it("reads the share of the window the last turn left in use", () => {
    rememberLegContext("ctx-test-a", { contextUsed: 42_000, contextSize: 200_000 });
    expect(legContextPct("ctx-test-a")).toBe(21);
  });

  it("keeps only the latest reading for each leg", () => {
    rememberLegContext("ctx-test-b", { contextUsed: 10, contextSize: 100 });
    rememberLegContext("ctx-test-b", { contextUsed: 75, contextSize: 100 });
    expect(legContextPct("ctx-test-b")).toBe(75);
  });

  it("has no reading until a turn reports one, and keeps the last one when a turn reports none", () => {
    expect(legContextPct("ctx-test-c")).toBeNull();
    rememberLegContext("ctx-test-c", { inputTokens: 5 });
    expect(legContextPct("ctx-test-c")).toBeNull();
    rememberLegContext("ctx-test-d", { contextUsed: 30, contextSize: 100 });
    rememberLegContext("ctx-test-d", null);
    expect(legContextPct("ctx-test-d")).toBe(30);
  });

  it("never reports more than the whole window", () => {
    rememberLegContext("ctx-test-e", { contextUsed: 150, contextSize: 100 });
    expect(legContextPct("ctx-test-e")).toBe(100);
  });
});
