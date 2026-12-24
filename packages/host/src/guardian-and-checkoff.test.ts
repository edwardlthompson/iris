import { describe, expect, it } from "vitest";
import { POST_BODY_STAGES } from "./supervisor/pipeline-postbody.js";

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
});
