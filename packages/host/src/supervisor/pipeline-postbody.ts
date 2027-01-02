import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { countOpenAgentRows, countOpenRows, isBuildPlanRequest } from "../pool-build-plan.js";
import { checkClaims } from "../pool-guard-evidence.js";
import { inspectAndRestoreDeletions } from "./deletions.js";
import { CROSS_MODEL_ADVERSARY_STAGE } from "./pipeline-adversary-stage.js";
import type { PostBodyStage } from "./pipeline-types.js";

const ACTION_PROMPT_RE =
  /\b(complete|implement|fix|edit|update|write|create|build|test|smoke|sprint|move|archive|check off)\b/i;
const CLAIMS_DONE_RE =
  /\b(shipped|created|updated|modified|edited|archived|build successful|tests?\s+pass(?:ed)?|checks?\s+pass(?:ed)?|verified by)\b/i;
const ZERO_OPEN_CLAIM_RE =
  /\b(0\s+open|zero\s+open|no\s+open\s+items|all\s+(?:items\s+)?archived|board\s+is\s+(?:now\s+)?clean)\b/i;
const BUILD_PLAN_ASK_RE = /\b(build.?plan|sprint\s+\d+|\/build|open items?)\b/i;
/** Consecutive check-off passes with zero row drops AND zero new file modifications before stopping. */
export const MAX_BUILD_PLAN_STALLS = 8;

function loadBuildPlan(ctx: {
  workRoot: string;
  readBuildPlan?: (() => string | null) | undefined;
}): { path: string; text: string | null } {
  const bpPath = join(ctx.workRoot, "BUILD_PLAN.md");
  if (ctx.readBuildPlan) return { path: bpPath, text: ctx.readBuildPlan() };
  if (!existsSync(bpPath)) return { path: bpPath, text: null };
  try {
    return { path: bpPath, text: readFileSync(bpPath, "utf8") };
  } catch {
    return { path: bpPath, text: null };
  }
}

export const POST_BODY_STAGES: readonly PostBodyStage[] = [
  {
    id: "zero_tool_claim",
    run: (ctx) => {
      if (ctx.chatOnly || ctx.toolCallsAttempted > 0) return { action: "pass" };
      if (!ACTION_PROMPT_RE.test(ctx.ask) && !CLAIMS_DONE_RE.test(ctx.replyBody))
        return { action: "pass" };
      if (!ctx.counters.zeroToolNudged && ctx.step < ctx.maxSteps - 1) {
        ctx.counters.zeroToolNudged = true;
        ctx.onNote?.(
          `${ctx.lastModel} replied without calling any tools; rejecting unverified summary and requiring tool execution.`,
        );
        return {
          action: "continue",
          stage: "zero_tool_claim",
          appendAssistant: ctx.replyBody,
          appendUser:
            "REJECTED: You called ZERO tools (0 reads, 0 edits, 0 commands) and cannot claim any files were changed or tests passed. Call read_file, list_files, edit_file, write_file, or propose_command now to inspect the repo and perform the real work.",
        };
      }
      return {
        action: "throw",
        stage: "zero_tool_claim",
        error: new Error(
          `Model ${ctx.lastModel} claimed completion without executing any tools (0 tool calls).`,
        ),
      };
    },
  },
  {
    id: "build_plan_zero_open_hallucination",
    run: (ctx) => {
      if (
        ctx.chatOnly ||
        ctx.counters.buildPlanHallucinationNudged ||
        ctx.step >= ctx.maxSteps - 1 ||
        !ZERO_OPEN_CLAIM_RE.test(ctx.replyBody)
      ) {
        return { action: "pass" };
      }
      const bp = loadBuildPlan(ctx);
      if (!bp.text) return { action: "pass" };
      const openRows = countOpenRows(bp.text, ctx.ask);
      if (openRows <= 0) return { action: "pass" };
      ctx.counters.buildPlanHallucinationNudged = true;
      ctx.onNote?.(
        `Rejected hallucinated "0 open" claim: BUILD_PLAN.md still has ${openRows} open 🔲 item(s).`,
      );
      return {
        action: "continue",
        stage: "build_plan_zero_open_hallucination",
        appendAssistant: ctx.replyBody,
        appendUser: `REJECTED: You claimed BUILD_PLAN.md is clean / 0 open, but ${bp.path} on disk STILL has ${openRows} open 🔲 item(s). Read BUILD_PLAN.md, complete and verify any unfinished work, update the checkboxes from 🔲 to ✅ in BUILD_PLAN.md, and only then reply with the true status.`,
      };
    },
  },
  {
    id: "build_plan_checkoff",
    run: (ctx) => {
      if (
        ctx.chatOnly ||
        ctx.step >= ctx.maxSteps - 2 ||
        !(BUILD_PLAN_ASK_RE.test(ctx.ask) || isBuildPlanRequest(ctx.ask)) ||
        !(ctx.turbo || ctx.goal || isBuildPlanRequest(ctx.ask))
      ) {
        return { action: "pass" };
      }
      const bp = loadBuildPlan(ctx);
      if (!bp.text) return { action: "pass" };
      const openRows = countOpenAgentRows(bp.text, ctx.ask);
      if (openRows <= 0) return { action: "pass" };
      // Only stop after MAX_BUILD_PLAN_STALLS consecutive passes with neither row progress nor new file edits
      // (so multi-step features and long builds never get cut off early, while truly blocked boards still stop).
      const prev = ctx.counters.lastBuildPlanOpenRows;
      const prevMods = ctx.counters.lastBuildPlanModifiedCount;
      const modCount = ctx.modifiedPaths.size;
      const madeBoardProgress = prev !== undefined && openRows < prev;
      const madeFileProgress = prevMods !== undefined && modCount > prevMods;
      if (prev !== undefined && !madeBoardProgress && !madeFileProgress) {
        const stalls = (ctx.counters.buildPlanStallCount ?? 0) + 1;
        ctx.counters.buildPlanStallCount = stalls;
        if (stalls >= MAX_BUILD_PLAN_STALLS) return { action: "pass" };
      } else {
        ctx.counters.buildPlanStallCount = 0;
      }
      ctx.counters.lastBuildPlanOpenRows = openRows;
      ctx.counters.lastBuildPlanModifiedCount = modCount;
      ctx.counters.buildPlanCheckoffNudges += 1;
      ctx.onNote?.(
        `BUILD_PLAN.md still has ${openRows} open 🔲 item(s) for the agent; continuing relentless pass #${ctx.counters.buildPlanCheckoffNudges}.`,
      );
      return {
        action: "continue",
        stage: "build_plan_checkoff",
        appendAssistant: ctx.replyBody,
        // Rule R-15: a row changes from 🔲 to ✅ only with evidence, so the check-off names the command or test behind it.
        appendUser: `DO NOT STOP YET: ${openRows} item(s) you own in BUILD_PLAN.md are still marked 🔲 open. Continue completing the remaining items now without summarizing or asking; [HUMAN], [ADB] and [AUTO] items belong to their owners, so leave them as they are. Change an item from 🔲 to ✅ only with evidence: the command or test you ran in this turn and its result for that item. Repeat until 0 agent items remain, and only then give your final summary.`,
      };
    },
  },
  {
    id: "deletion_shrinkage_guard",
    run: async (ctx) => {
      if (
        ctx.chatOnly ||
        !ctx.turnCheckpoint ||
        ctx.counters.deletionGuardNudged ||
        ctx.step >= ctx.maxSteps - 1
      ) {
        return { action: "pass" };
      }
      const delGuard = await inspectAndRestoreDeletions({
        repoRoot: ctx.workRoot,
        baseRef: ctx.turnCheckpoint.baseRef,
        brief: ctx.ask || ctx.prompt,
        candidatePaths: ctx.modifiedPaths,
      });
      if (!delGuard.message) return { action: "pass" };
      ctx.counters.deletionGuardNudged = true;
      ctx.onNote?.(delGuard.message);
      return {
        action: "continue",
        stage: "deletion_shrinkage_guard",
        appendAssistant: ctx.replyBody,
        appendUser: delGuard.message,
      };
    },
  },
  {
    id: "guardian_claims",
    run: (ctx) => {
      const claims = checkClaims(ctx.replyBody, [...ctx.guardLedger]);
      const blocking = claims.filter((v) => v.severity === "block");
      if (
        blocking.length &&
        !ctx.chatOnly &&
        !ctx.counters.claimNudged &&
        ctx.step < ctx.maxSteps - 1
      ) {
        ctx.counters.claimNudged = true;
        const why = blocking.map((v) => v.message).join(" ");
        ctx.onNote?.(`Guardian rejected the report: ${why}`);
        return {
          action: "continue",
          stage: "guardian_claims",
          appendAssistant: ctx.replyBody,
          appendUser: `GUARDIAN REJECTED YOUR REPORT. ${why} Run the build or test now, quote its summary line exactly, and report only what that run shows.`,
        };
      }
      // Rule R-14: a success claim that the run still contradicts after its one nudge (or with no step left to nudge) is
      // not passed. The turn fails and names the claim, so the owner never reads an unverified success as a pass.
      if (blocking.length && !ctx.chatOnly) {
        const why = blocking.map((v) => v.message).join(" ");
        return {
          action: "throw",
          stage: "guardian_claims",
          error: new Error(
            `The guardian did not pass this reply. It claims success that the run does not show. ${why} Nothing in it is marked verified.`,
          ),
        };
      }
      const guardianNote = claims.length
        ? `\n\nGuardian note: ${claims.map((v) => v.message).join(" ")}`
        : "";
      return { action: "pass", guardianNote };
    },
  },
  CROSS_MODEL_ADVERSARY_STAGE,
];
