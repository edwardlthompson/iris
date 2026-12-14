import { describe, expect, it } from "vitest";
import { LIMIT_COOLDOWN_MS, limitFromTurn, limitKindOf, normalizeCliUsage } from "./cli-usage.js";

describe("normalizeCliUsage", () => {
  it("reads the token counts Antigravity reports on each prompt", () => {
    expect(
      normalizeCliUsage({
        inputTokens: 14889,
        outputTokens: 325,
        cachedReadTokens: 10424,
        cachedWriteTokens: 0,
        thoughtTokens: 225,
        totalTokens: 25638,
      }),
    ).toEqual({ inputTokens: 14889, outputTokens: 325, totalTokens: 25638 });
  });

  it("converts Grok's cost in USD ticks (10^10 ticks per dollar)", () => {
    const usage = normalizeCliUsage({ inputTokens: 100, outputTokens: 5, costUsdTicks: 527160000 });
    expect(usage?.costUsd).toBeCloseTo(0.052716, 6);
  });

  it("returns null when the CLI reports nothing usable", () => {
    expect(normalizeCliUsage(null)).toBeNull();
    expect(normalizeCliUsage("usage")).toBeNull();
    expect(normalizeCliUsage({})).toBeNull();
    expect(normalizeCliUsage({ inputTokens: -4, outputTokens: Number.NaN })).toBeNull();
  });
});

describe("limitKindOf", () => {
  it("recognises the limit messages the CLIs print when a plan runs out", () => {
    expect(limitKindOf("You hit your weekly limit.")).toBe("exhausted");
    expect(limitKindOf("You've hit your spending cap.")).toBe("exhausted");
    expect(limitKindOf("Usage limit reached")).toBe("exhausted");
    expect(limitKindOf("You hit your free usage limit.")).toBe("exhausted");
    expect(limitKindOf("run out of credits")).toBe("exhausted");
    expect(limitKindOf("status 402")).toBe("exhausted");
    expect(limitKindOf("FREE_USER_USAGE_LIMIT")).toBe("exhausted");
  });

  it("treats a rate limit or resource exhaustion as a short pause, not a spent plan", () => {
    expect(limitKindOf("rate limit exceeded; sleeping.")).toBe("rate");
    expect(limitKindOf("RESOURCE_EXHAUSTED")).toBe("rate");
    expect(limitKindOf("status 429")).toBe("rate");
  });

  it("ignores messages that only mention limits", () => {
    expect(limitKindOf("Usage limits are managed by your team.")).toBeNull();
    expect(limitKindOf("Hello, world")).toBeNull();
  });
});

describe("limitFromTurn", () => {
  it("reads a failed turn's message", () => {
    expect(limitFromTurn({ stopReason: "error:You hit your weekly limit.", text: "" })).toEqual({
      kind: "exhausted",
      message: "error:You hit your weekly limit.",
    });
    expect(limitFromTurn({ stopReason: "error:rate limit exceeded", text: "" })?.kind).toBe("rate");
    expect(limitFromTurn({ stopReason: "error:quota exceeded", text: "" })?.kind).toBe("exhausted");
  });

  it("reads a short normal reply that is only a limit notice", () => {
    expect(
      limitFromTurn({ stopReason: "end_turn", text: "You hit your free usage limit." }),
    ).toEqual(expect.objectContaining({ kind: "exhausted" }));
  });

  it("does not park a leg for a long reply that happens to mention a limit", () => {
    const long = `Here is how rate limits work. ${"x".repeat(400)} You hit your weekly limit sometimes.`;
    expect(limitFromTurn({ stopReason: "end_turn", text: long })).toBeNull();
  });

  it("ignores ordinary replies and cancelled turns", () => {
    expect(limitFromTurn({ stopReason: "end_turn", text: "Done." })).toBeNull();
    expect(limitFromTurn({ stopReason: "cancelled", text: "" })).toBeNull();
  });
});

describe("LIMIT_COOLDOWN_MS", () => {
  it("keeps a spent leg out for an hour, and a rate-limited leg for two minutes", () => {
    expect(LIMIT_COOLDOWN_MS.exhausted).toBe(60 * 60_000);
    expect(LIMIT_COOLDOWN_MS.rate).toBe(2 * 60_000);
  });
});

describe("normalizeCliUsage context window", () => {
  it("keeps the context used and the window size from an ACP usage_update", () => {
    const usage = normalizeCliUsage({ sessionUpdate: "usage_update", used: 42_000, size: 200_000 });
    expect(usage?.contextUsed).toBe(42_000);
    expect(usage?.contextSize).toBe(200_000);
  });

  it("ignores used and size on anything that is not a usage_update", () => {
    expect(normalizeCliUsage({ used: 5, size: 10 })).toBeNull();
  });

  it("drops a window size that is missing or zero", () => {
    expect(
      normalizeCliUsage({ sessionUpdate: "usage_update", used: 5, size: 0 })?.contextSize,
    ).toBeUndefined();
    expect(
      normalizeCliUsage({ sessionUpdate: "usage_update", used: 5 })?.contextUsed,
    ).toBeUndefined();
  });
});
