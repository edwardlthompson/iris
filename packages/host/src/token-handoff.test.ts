import { describe, expect, it } from "vitest";
import { ClaudeRunError } from "./claude-failure.js";
import { AmbiguousSubmitError } from "./leg-failover.js";
import { outOfTokens, tokenHandoffPrompt } from "./token-handoff.js";

describe("outOfTokens", () => {
  it("recognises a model that ran out of context or tokens", () => {
    expect(outOfTokens(new Error("Claude Code stopped (error:max_tokens)"))).toBe(true);
    expect(outOfTokens(new Error("prompt is too long: 210000 tokens > 200000 maximum"))).toBe(true);
    expect(outOfTokens(new Error("Context window exceeded"))).toBe(true);
    expect(outOfTokens(new ClaudeRunError("error:success", "Claude usage limit reached.", 3))).toBe(
      true,
    );
    expect(outOfTokens(new Error("Third-party quota reached. Resets in 129h49m5s."))).toBe(true);
  });

  it("does not treat turn limits, refusals for credits, or other errors as running out", () => {
    expect(outOfTokens(new ClaudeRunError("error:error_max_turns", "Ran out of turns.", 4))).toBe(
      false,
    );
    expect(outOfTokens(new Error("Fable 5.2 requires usage credits."))).toBe(false);
    expect(outOfTokens(new Error("agent exited (1)"))).toBe(false);
  });

  it("never treats a possibly sent submit as a token failure", () => {
    expect(outOfTokens(new AmbiguousSubmitError("token limit reached while submitting"))).toBe(
      false,
    );
  });
});

describe("tokenHandoffPrompt", () => {
  it("carries the original request and what the last agent reported", () => {
    const prompt = tokenHandoffPrompt("Fix the login bug", [
      { from: "Claude Opus", partial: "I traced it to the session cookie." },
    ]);
    expect(prompt).toContain("Claude Opus ran out of tokens");
    expect(prompt).toContain("Original request:\nFix the login bug");
    expect(prompt).toContain(
      "What Claude Opus reported before it stopped: I traced it to the session cookie.",
    );
  });

  it("tells the next agent to check the repo and not redo finished steps", () => {
    const prompt = tokenHandoffPrompt("Add a test", [{ from: "GPT", partial: "" }]);
    expect(prompt).toMatch(/Check the repo/);
    expect(prompt).toMatch(/do not redo finished steps/);
    expect(prompt).toContain("GPT stopped without a report.");
  });

  it("names every agent that ran out, in order, and trims a long report", () => {
    const prompt = tokenHandoffPrompt("Ship it", [
      { from: "Claude Opus", partial: "a".repeat(5000) },
      { from: "Claude Sonnet", partial: "b".repeat(5000) },
    ]);
    expect(prompt).toContain("Claude Opus, then Claude Sonnet ran out of tokens");
    expect(prompt.length).toBeLessThan(2000);
  });
});
