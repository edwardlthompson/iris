import { describe, expect, it } from "vitest";
import { ClaudeRunError, claudeFailureText } from "./claude-failure.js";

describe("ClaudeRunError", () => {
  it("puts the CLI's own reason in the message the phone shows", () => {
    const err = new ClaudeRunError("error:success", "Fable 5.2 requires usage credits.", 0);
    expect(err.message).toBe(
      "Claude Code stopped (error:success): Fable 5.2 requires usage credits.",
    );
  });

  it("keeps the message on one line and to a sane length", () => {
    const err = new ClaudeRunError("error:success", `first line\nsecond ${"x".repeat(400)}`, 0);
    expect(err.message).not.toContain("\n");
    expect(err.message.length).toBeLessThan(400);
  });

  it("stays plain when the CLI gave no reason", () => {
    const err = new ClaudeRunError("error:error_max_turns", "", 0);
    expect(err.message).toBe("Claude Code stopped (error:error_max_turns)");
  });
});

describe("claudeFailureText", () => {
  it("keeps the reason and says the prompt was not re-run elsewhere", () => {
    const err = new ClaudeRunError("error:success", "Fable 5.2 requires usage credits.", 0);
    const text = claudeFailureText(err.message);
    expect(text).toContain("Fable 5.2 requires usage credits.");
    expect(text).toContain("not re-run on another leg");
  });
});
