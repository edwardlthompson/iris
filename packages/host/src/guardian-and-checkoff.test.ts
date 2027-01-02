import { describe, expect, it } from "vitest";
import { MAX_BUILD_PLAN_STALLS, POST_BODY_STAGES } from "./supervisor/pipeline-postbody.js";

// Rules R-14 and R-15 (docs/IRIS_RULES.md).
// R-14: a claim the guardian blocks is not passed as clean after its one nudge.
// R-15: a build-plan check-off names the evidence behind it.

type StageResult = { action: string; stage?: string; appendUser?: string; guardianNote?: string };

const DEFAULT_COUNTERS = {
  claimNudged: false,
  buildPlanCheckoffNudges: 0,
  buildPlanHallucinationNudged: false,
};

function run(
  id: string,
  over: Record<string, unknown> & { counters?: Record<string, unknown> } = {},
) {
  const stage = POST_BODY_STAGES.find((s) => s.id === id);
  if (!stage) throw new Error(`no post-body stage named ${id}`);
  const { counters, ...rest } = over;
  const ctx = {
    chatOnly: false,
    turbo: true,
    goal: false,
    step: 0,
    maxSteps: 10,
    ask: "Complete the open items on the build plan",
    replyBody: "",
    modifiedPaths: new Set<string>(),
    guardLedger: [],
    workRoot: ".",
    readBuildPlan: () => "- 🔲 Wire the thing\n",
    onNote: () => {},
    ...rest,
    counters: { ...DEFAULT_COUNTERS, ...counters },
  };
  return stage.run(ctx as never) as StageResult;
}

describe("R-14: a claim the guardian still blocks is not passed clean", () => {
  it("nudges once on an unverified success claim", () => {
    const out = run("guardian_claims", { replyBody: "All tests pass." });

    expect(out.action).toBe("continue");
    expect(out.stage).toBe("guardian_claims");
  });

  it("fails the reply, instead of passing it, when the claim is still blocked after its nudge", () => {
    const out = run("guardian_claims", {
      replyBody: "All tests pass.",
      counters: { claimNudged: true },
    });

    expect(out.action).toBe("throw");
  });
});

describe("R-15: a build-plan check-off names its evidence", () => {
  it("nudges once when open rows remain after a build-plan request", () => {
    const out = run("build_plan_checkoff", {});

    expect(out.action).toBe("continue");
    expect(out.stage).toBe("build_plan_checkoff");
    expect(out.appendUser).toMatch(/BUILD_PLAN\.md/);
  });

  it("the nudge asks for the evidence behind each check-off", () => {
    const out = run("build_plan_checkoff", {});

    expect(out.appendUser ?? "").toMatch(/evidence/i);
  });

  it("keeps nudging after BUILD_PLAN.md was modified once while open agent rows remain", () => {
    const out = run("build_plan_checkoff", {
      turbo: false,
      goal: false,
      modifiedPaths: new Set(["BUILD_PLAN.md"]),
      counters: { buildPlanCheckoffNudges: 1, lastBuildPlanOpenRows: 40 },
      readBuildPlan: () => "- 🔲 [AGENT] Row 1\n- 🔲 [AGENT] Row 2\n",
    });

    expect(out.action).toBe("continue");
    expect(out.appendUser).toMatch(/2 item\(s\)/);
  });

  it("resets the stall counter when new files were modified even if open rows stayed flat", () => {
    const out = run("build_plan_checkoff", {
      modifiedPaths: new Set(["a.ts", "b.ts"]),
      counters: {
        buildPlanCheckoffNudges: 3,
        lastBuildPlanOpenRows: 5,
        lastBuildPlanModifiedCount: 1,
        buildPlanStallCount: MAX_BUILD_PLAN_STALLS - 1,
      },
      readBuildPlan: () =>
        "- 🔲 [AGENT] A\n- 🔲 [AGENT] B\n- 🔲 [AGENT] C\n- 🔲 [AGENT] D\n- 🔲 [AGENT] E\n",
    });

    expect(out.action).toBe("continue");
  });

  it("stops nudging after MAX_BUILD_PLAN_STALLS consecutive stalled passes with zero progress", () => {
    const out = run("build_plan_checkoff", {
      counters: {
        buildPlanCheckoffNudges: MAX_BUILD_PLAN_STALLS,
        lastBuildPlanOpenRows: 5,
        lastBuildPlanModifiedCount: 0,
        buildPlanStallCount: MAX_BUILD_PLAN_STALLS - 1,
      },
      readBuildPlan: () =>
        "- 🔲 [AGENT] A\n- 🔲 [AGENT] B\n- 🔲 [AGENT] C\n- 🔲 [AGENT] D\n- 🔲 [AGENT] E\n",
    });

    expect(out.action).toBe("pass");
  });
});
