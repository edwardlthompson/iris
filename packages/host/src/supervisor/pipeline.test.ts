import { describe, expect, it } from "vitest";
import {
  createPipelineCounters,
  POST_BODY_STAGES,
  PRE_BODY_STAGES,
  runPostBodyPipeline,
  runPreBodyPipeline,
  type PostBodyStageContext,
  type PreBodyStageContext,
} from "./pipeline.js";

function basePre(overrides: Partial<PreBodyStageContext> = {}): PreBodyStageContext {
  return {
    prompt: "Explain how routing works",
    ask: "Explain how routing works",
    rawContent: "Routing uses AA scores.",
    replyContent: "Routing uses AA scores.",
    lastModel: "venice/qwen-3-6-plus",
    workRoot: "/tmp/repo",
    step: 2,
    maxSteps: 30,
    depth: 0,
    chatOnly: false,
    turbo: true,
    goal: false,
    readOnly: false,
    skipCompletionCheck: false,
    steerPendingCount: 0,
    steps: ["read_file: src/route.ts"],
    modifiedPaths: new Set(),
    otherRepoEdits: new Set(),
    ranVerifyCmd: false,
    verifyBudget: 1,
    latestPlanSteps: [],
    counters: createPipelineCounters(),
    ...overrides,
  };
}

function basePost(overrides: Partial<PostBodyStageContext> = {}): PostBodyStageContext {
  return {
    ...basePre(),
    replyBody: "Routing uses AA scores.",
    toolCallsAttempted: 1,
    guardLedger: [],
    ...overrides,
  };
}

describe("supervisor/pipeline ordered pure stages (#96)", () => {
  it("lists all expected pre-body and post-body stage ids in deterministic order", () => {
    expect(PRE_BODY_STAGES.map((s) => s.id)).toEqual([
      "malformed_dsml",
      "steer_pending",
      "patch_retry",
      "auto_verify",
      "completion_nudge",
      "chat_only_zero_tool",
      "turbo_bailout",
      "turbo_plan_continuation",
    ]);
    expect(POST_BODY_STAGES.map((s) => s.id)).toEqual([
      "zero_tool_claim",
      "build_plan_zero_open_hallucination",
      "build_plan_checkoff",
      "deletion_shrinkage_guard",
      "guardian_claims",
      "cross_model_adversary",
    ]);
  });

  it("retries malformed DSML/tool_call markup up to 2 times and decrements step", async () => {
    const counters = createPipelineCounters();
    const v1 = await runPreBodyPipeline(basePre({ replyContent: "</tool_call>", counters }));
    expect(v1).toMatchObject({ action: "continue", stage: "malformed_dsml", decrementStep: true });
    expect(counters.dsmlRetries).toBe(1);
    await runPreBodyPipeline(basePre({ replyContent: "</tool_call>", counters }));
    const v3 = await runPreBodyPipeline(basePre({ replyContent: "</tool_call>", counters }));
    expect(v3.action).toBe("pass");
  });

  it("runs auto_verify when files were modified in Turbo and nudges self-heal on failure", async () => {
    let verifyCalled = 0;
    const v = await runPreBodyPipeline(
      basePre({
        modifiedPaths: new Set(["src/a.ts"]),
        runVerify: async () => {
          verifyCalled += 1;
          return { ran: true, ok: false, command: "pnpm test", output: "FAIL src/a.test.ts" };
        },
      }),
    );
    expect(verifyCalled).toBe(1);
    expect(v).toMatchObject({ action: "continue", stage: "auto_verify" });
  });

  it("rejects zero-tool completion claims once with a nudge, then throws on repeat", async () => {
    const counters = createPipelineCounters();
    const ctx = basePost({
      ask: "Fix the broken test in src/a.ts",
      replyBody: "Shipped the fix and tests passed.",
      toolCallsAttempted: 0,
      counters,
    });
    const first = await runPostBodyPipeline(ctx);
    expect(first).toMatchObject({ action: "continue", stage: "zero_tool_claim" });
    const second = await runPostBodyPipeline(ctx);
    expect(second.action).toBe("throw");
  });

  it("catches hallucinated '0 open' BUILD_PLAN claims when open rows remain on disk", async () => {
    const v = await runPostBodyPipeline(
      basePost({
        replyBody: "All items are complete; BUILD_PLAN.md now has 0 open items.",
        readBuildPlan: () => "- 🔲 [AGENT][LOCAL] **#99** Still open — scope: src",
      }),
    );
    expect(v).toMatchObject({ action: "continue", stage: "build_plan_zero_open_hallucination" });
  });
});
