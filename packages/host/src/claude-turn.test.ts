import { beforeEach, describe, expect, it } from "vitest";
import {
  claudeTurnActive,
  resetClaudeTurnForTests,
  runClaudeTurn,
  steerClaudeTurn,
  stoppedWaitingOnExternalCi,
  type TurnRun,
} from "./claude-turn.js";

beforeEach(() => resetClaudeTurnForTests());

/** A fake Claude run: resolves when `finish` is called, or early when interrupted. */
function fakeRunner(script: Array<(p: string) => TurnRun | "interrupted">) {
  const calls: Array<{ prompt: string; resume?: string }> = [];
  let interrupts = 0;
  const run = async (prompt: string, resume?: string): Promise<TurnRun> => {
    calls.push({ prompt, ...(resume ? { resume } : {}) });
    const step = script[calls.length - 1]!;
    const out = step(prompt);
    if (out === "interrupted") return { stopReason: "interrupted", sessionId: "sess-1", texts: [] };
    return out;
  };
  const interrupt = () => {
    interrupts += 1;
    return true;
  };
  return { run, interrupt, calls, interrupts: () => interrupts };
}

describe("runClaudeTurn steering", () => {
  it("runs one prompt with no steer and returns its reply", async () => {
    const r = fakeRunner([
      () => ({ stopReason: "submitted", sessionId: "sess-1", texts: ["done"] }),
    ]);
    const out = await runClaudeTurn("build it", r.run, r.interrupt);
    expect(out.texts).toEqual(["done"]);
    expect(r.calls).toEqual([{ prompt: "build it" }]);
    expect(claudeTurnActive()).toBe(false);
  });

  it("a steer interrupts the run and resumes the same session with the new text", async () => {
    const r = fakeRunner([
      () => "interrupted",
      () => ({ stopReason: "submitted", sessionId: "sess-1", texts: ["changed course"] }),
    ]);
    const pending = runClaudeTurn("refactor the parser", r.run, r.interrupt);
    expect(claudeTurnActive()).toBe(true);
    expect(steerClaudeTurn("skip the tests, just the parser")).toBe(true);
    const out = await pending;
    expect(r.interrupts()).toBe(1);
    expect(r.calls[1]).toEqual({ prompt: "skip the tests, just the parser", resume: "sess-1" });
    expect(out.texts).toEqual(["changed course"]);
    expect(claudeTurnActive()).toBe(false);
  });

  it("steer returns false when no Claude turn is running", () => {
    expect(steerClaudeTurn("hello")).toBe(false);
  });

  it("a failed run rejects and clears the active turn", async () => {
    const boom = async () => {
      throw new Error("Claude Code exited 1");
    };
    await expect(runClaudeTurn("x", boom, () => true)).rejects.toThrow("exited 1");
    expect(claudeTurnActive()).toBe(false);
  });

  it("never auto-nudges Claude back in when it stopped waiting on queued external CI", async () => {
    const msg =
      "The changes are committed, pushed, and in PR #144. I stopped before merging and releasing because two required checks are still queued.";
    expect(stoppedWaitingOnExternalCi(msg)).toBe(true);
    const r = fakeRunner([() => ({ stopReason: "submitted", sessionId: "sess-ci", texts: [msg] })]);
    const out = await runClaudeTurn("ship it", r.run, r.interrupt);
    expect(r.calls).toHaveLength(1);
    expect(out.texts[0]).toBe(msg);
  });
});
