import { describe, expect, it } from "vitest";
import { evaluateTurnCompletion, StuckLoopTracker } from "./pool-agent-intel.js";

describe("pool-agent-intel (#59, #60, #64)", () => {
  it("nudges when files were edited without verification", () => {
    const res = evaluateTurnCompletion({
      replyText: "Done updating foo.ts.",
      modifiedCount: 1,
      ranVerifyCmd: false,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(res.action).toBe("nudge");
    if (res.action === "nudge") expect(res.reason).toBe("unverified_edits");
  });

  it("nudges on passive recommendations unless a true human gate is mentioned", () => {
    const passive = evaluateTurnCompletion({
      replyText: "Next steps: please run `pnpm test` to verify.",
      modifiedCount: 0,
      ranVerifyCmd: false,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(passive.action).toBe("nudge");
    if (passive.action === "nudge") expect(passive.reason).toBe("unattempted_recommendations");

    const oauth = evaluateTurnCompletion({
      replyText: "I could not finish because Google OAuth login is required.",
      modifiedCount: 0,
      ranVerifyCmd: false,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(oauth.action).toBe("accept");

    const queuedCi = evaluateTurnCompletion({
      replyText: "Two required checks are still queued on PR #42.",
      modifiedCount: 0,
      ranVerifyCmd: true,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(queuedCi.action).toBe("nudge");
    if (queuedCi.action === "nudge") {
      expect(queuedCi.reason).toBe("unfinished_ci");
      expect(queuedCi.message).toMatch(/gh run watch/);
    }

    const redCi = evaluateTurnCompletion({
      replyText: "The CI workflow failed after pushing.",
      modifiedCount: 0,
      ranVerifyCmd: true,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(redCi.action).toBe("nudge");
    if (redCi.action === "nudge") expect(redCi.reason).toBe("unfinished_ci");

    const waitingBg = evaluateTurnCompletion({
      replyText:
        "I'm waiting for the CI watch to finish. I haven't merged #148 or built the installers yet.",
      modifiedCount: 0,
      ranVerifyCmd: true,
      hasCommandTool: true,
      nudgesUsed: 0,
    });
    expect(waitingBg.action).toBe("nudge");
    if (waitingBg.action === "nudge") {
      expect(waitingBg.reason).toBe("unfinished_ci");
      expect(waitingBg.message).toMatch(/foreground/i);
    }
  });

  it("escalates on 2 repeated errors or 3 consecutive tool errors", () => {
    const tracker = new StuckLoopTracker();
    expect(tracker.recordError("edit_file", "target not found").escalate).toBe(false);
    expect(tracker.recordError("edit_file", "target not found").escalate).toBe(true);

    const t2 = new StuckLoopTracker();
    expect(t2.recordError("a", "err1").escalate).toBe(false);
    expect(t2.recordError("b", "err2").escalate).toBe(false);
    expect(t2.recordError("c", "err3").escalate).toBe(true);
  });
});
