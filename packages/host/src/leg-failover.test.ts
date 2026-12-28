import { describe, expect, it } from "vitest";
import { ClaudeRunError } from "./claude-failure.js";
import {
  actionForCliTimeout,
  AmbiguousSubmitError,
  mayFailOver,
  refusedBeforeRun,
} from "./leg-failover.js";

const FABLE_NEEDS_CREDITS =
  "Fable 5.2 requires usage credits. Switch to another model, or manage usage credits at https://claude.ai/settings/usage?from=cc_cli_limit_message, to continue.";
const SUBSCRIPTION_ENDED =
  "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due · Pay or renew at https://claude.ai/settings/billing";

describe("leg failover", () => {
  it("allows another leg when the prompt was certainly not sent", () => {
    expect(mayFailOver(new Error("antigravity disabled: ide_closed"))).toBe(true);
  });

  it("blocks another leg after a submit that may already have happened", () => {
    const err = new AmbiguousSubmitError("Cursor did not accept the prompt within 20s");
    expect(mayFailOver(err)).toBe(false);
  });

  it("blocks another leg once a command-line run has started, whatever the error", () => {
    expect(mayFailOver(new Error("agent exited (1)"), true)).toBe(false);
  });

  it("still lets another leg take a prompt when the leg never started it", () => {
    expect(mayFailOver(new Error("agent is not installed"), false)).toBe(true);
  });
});

describe("CLI idle timeout", () => {
  it("failovers when the agent stalled before any tool ran", () => {
    expect(actionForCliTimeout(false)).toBe("failover");
  });

  it("surfaces an error when tools already ran (never toast as ready)", () => {
    expect(actionForCliTimeout(true)).toBe("error");
  });
});

describe("Claude refusals that ran nothing", () => {
  it("lets the next model take a prompt that Fable refused for lack of usage credits", () => {
    expect(refusedBeforeRun(new ClaudeRunError("error:success", FABLE_NEEDS_CREDITS, 0))).toBe(
      true,
    );
  });

  it("lets the next model take a prompt when Claude's subscription or billing fails before any tool", () => {
    expect(refusedBeforeRun(new ClaudeRunError("error:success", SUBSCRIPTION_ENDED, 0))).toBe(true);
    expect(refusedBeforeRun(new ClaudeRunError("error:success", SUBSCRIPTION_ENDED, 1))).toBe(
      false,
    );
  });

  it("never moves on once a tool has already run", () => {
    expect(refusedBeforeRun(new ClaudeRunError("error:success", FABLE_NEEDS_CREDITS, 2))).toBe(
      false,
    );
  });

  it("does not treat other Claude errors as a refusal", () => {
    const other = new ClaudeRunError("error:error_max_turns", "Ran out of turns.", 0);
    expect(refusedBeforeRun(other)).toBe(false);
  });

  it("ignores errors from other legs", () => {
    expect(refusedBeforeRun(new Error("Fable 5.2 requires usage credits."))).toBe(false);
  });
});
