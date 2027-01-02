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

  it("relentlessly nudges Claude back in when it stops waiting on queued or red CI until CI is green", async () => {
    const queued =
      "The changes are committed, pushed, and in PR #144. I stopped before merging and releasing because two required checks are still queued.";
    const bgWait =
      "I'm waiting for the CI watch to finish. I haven't merged #148 or built the installers yet.";
    const red = "The CI workflow failed on lint; push needs a fix.";
    expect(stoppedWaitingOnExternalCi(queued)).toBe(true);
    expect(stoppedWaitingOnExternalCi(bgWait)).toBe(true);
    expect(stoppedWaitingOnExternalCi(red)).toBe(true);
    const r = fakeRunner([
      () => ({ stopReason: "submitted", sessionId: "sess-ci", texts: [queued] }),
      () => ({ stopReason: "submitted", sessionId: "sess-ci", texts: [bgWait] }),
      () => ({ stopReason: "submitted", sessionId: "sess-ci", texts: [red] }),
      () => ({
        stopReason: "submitted",
        sessionId: "sess-ci",
        texts: ["Fixed lint, pushed, all checks passed, and merged PR #144."],
      }),
    ]);
    const out = await runClaudeTurn("ship it", r.run, r.interrupt);
    expect(r.calls).toHaveLength(4);
    expect(r.calls[1]?.prompt).toMatch(/gh run watch/);
    expect(r.calls[2]?.prompt).toMatch(/foreground/i);
    expect(r.calls[3]?.prompt).toMatch(/--log-failed/);
    expect(out.texts[0]).toContain("all checks passed");
  });

  it("caps relentless auto-nudges so a stuck turn cannot loop forever", async () => {
    const queued = "Two required checks are still queued.";
    const r = fakeRunner(
      Array.from({ length: 505 }, () => () => ({
        stopReason: "submitted",
        sessionId: "sess-cap",
        texts: [queued],
      })),
    );
    await runClaudeTurn("ship it", r.run, r.interrupt);
    expect(r.calls).toHaveLength(501); // 1 initial + 500 max auto-nudges
  });

  it("resumes past 60 rounds via continuePrompt without burning the manual steer counter", async () => {
    let remaining = 75;
    const r = fakeRunner(
      Array.from({ length: 80 }, (_, idx) => () => ({
        stopReason: "submitted",
        sessionId: "sess-long",
        texts: [idx >= 75 ? "All rows done." : `Finished row ${idx + 1}.`],
      })),
    );
    const out = await runClaudeTurn("Complete BUILD_PLAN.md", r.run, r.interrupt, undefined, () => {
      if (remaining <= 0) return null;
      const n = remaining;
      remaining -= 1;
      return `Continue: ${n} open rows remain.`;
    });
    expect(r.calls).toHaveLength(76);
    expect(out.texts[0]).toBe("All rows done.");
  });

  it("resumes via continuePrompt until BUILD_PLAN.md has no remaining items", async () => {
    let remaining = 2;
    const r = fakeRunner([
      () => ({ stopReason: "submitted", sessionId: "sess-bp", texts: ["Finished row 1."] }),
      () => ({ stopReason: "submitted", sessionId: "sess-bp", texts: ["Finished row 2."] }),
      () => ({ stopReason: "submitted", sessionId: "sess-bp", texts: ["All rows done."] }),
    ]);
    const out = await runClaudeTurn("Complete BUILD_PLAN.md", r.run, r.interrupt, undefined, () => {
      if (remaining <= 0) return null;
      const n = remaining;
      remaining -= 1;
      return `Continue: ${n} open rows remain.`;
    });
    expect(r.calls).toHaveLength(3);
    expect(r.calls[1]?.resume).toBe("sess-bp");
    expect(r.calls[2]?.resume).toBe("sess-bp");
    expect(out.texts[0]).toBe("All rows done.");
  });
});
