import { evaluateTurnCompletion } from "../pool-agent-intel.js";
import { hasMalformedTextToolCall } from "../pool-tool-repair.js";
import { advanceGreenRatchet } from "./checkpoint.js";
import { isSmallOrLocalModel } from "./local-profile.js";
import type { PreBodyStage } from "./pipeline-types.js";

const CHAT_ONLY_FILE_RE =
  /\b(?:(?:save|export|append|create|update|edit|modify)\b[\s\S]{0,40}\b(?:file|spreadsheet|xlsx|xls|csv|json|pdf|chart|graph|document|report)|[\w.-]+\.(?:csv|json|xlsx|xls|pdf|docx|pptx|md|txt))\b/i;

const NO_FILE_ACTION_RE =
  /\b(?:do not|don't|never|without)\s+(?:create|write|edit|modify|update|touch|save)\b/i;

const TURBO_BAILOUT_RE =
  /(?:remaining recommendations|recommended next steps|files changed:\s*none|next steps:|would you like me to|want me to apply|not reached)/i;

const TURBO_REMAINING_RE =
  /(?:remaining issues|remaining work|remaining tasks?|not yet fixed|not yet implemented|left to do|next steps|still needs?|still requires?|cannot be run)/i;

export const PRE_BODY_STAGES: readonly PreBodyStage[] = [
  {
    id: "malformed_dsml",
    run: (ctx) => {
      if (!hasMalformedTextToolCall(ctx.replyContent) || ctx.counters.dsmlRetries >= 2) {
        return { action: "pass" };
      }
      ctx.counters.dsmlRetries += 1;
      return {
        action: "continue",
        stage: "malformed_dsml",
        decrementStep: true,
        appendUser:
          "Your last message emitted raw <DSML> / <tool_call> markup as plain text instead of a structured tool call. Call the tool using the JSON tool-calling API.",
      };
    },
  },
  {
    id: "steer_pending",
    run: (ctx) => {
      if (!ctx.steerPendingCount) return { action: "pass" };
      return { action: "continue", stage: "steer_pending", appendAssistant: ctx.rawContent };
    },
  },
  {
    id: "patch_retry",
    run: (ctx) => {
      const failed = ctx.steps.some((s) => s.startsWith("propose_patch: Patch failed"));
      if (!failed || ctx.counters.patchRetry) return { action: "pass" };
      ctx.counters.patchRetry = true;
      return {
        action: "continue",
        stage: "patch_retry",
        decrementStep: true,
        appendUser:
          "The patch failed. Call edit_file or propose_patch once to complete the edit. Do not explain.",
      };
    },
  },
  {
    id: "auto_verify",
    run: async (ctx) => {
      const goalTurn = ctx.goal && !ctx.chatOnly;
      if (
        !(ctx.turbo || goalTurn) ||
        ctx.depth !== 0 ||
        ctx.modifiedPaths.size === 0 ||
        ctx.ranVerifyCmd ||
        ctx.counters.verifyRounds >= ctx.verifyBudget ||
        ctx.counters.verifiedAtStep === ctx.steps.length ||
        !ctx.runVerify
      ) {
        return { action: "pass" };
      }
      ctx.counters.verifyRounds += 1;
      const v = await ctx.runVerify();
      if (!v.ran) return { action: "pass" };
      ctx.onNote?.(
        v.ok
          ? `Auto-verify passed (${v.command}).${v.screenshotPath ? ` Screenshot: ${v.screenshotPath}` : ""}`
          : `Auto-verify failed (${v.command}); running self-heal pass…`,
      );
      if (!v.ok) {
        return {
          action: "continue",
          stage: "auto_verify",
          appendAssistant: ctx.rawContent,
          appendUser: `Auto-verification (${v.command}) failed after your edits:\n${v.output.slice(0, 3000)}\n\nFix the errors now and verify again.`,
        };
      }
      ctx.counters.verifiedAtStep = ctx.steps.length;
      if (ctx.turnCheckpoint) await advanceGreenRatchet(ctx.turnCheckpoint).catch(() => false);
      if (ctx.onAutoCommit) await ctx.onAutoCommit().catch(() => undefined);
      return { action: "pass" };
    },
  },
  {
    id: "completion_nudge",
    run: (ctx) => {
      if (ctx.chatOnly || ctx.skipCompletionCheck) return { action: "pass" };
      const maxNudges = isSmallOrLocalModel(ctx.lastModel) ? 60 : 500;
      const completion = evaluateTurnCompletion({
        replyText: ctx.rawContent,
        modifiedCount: ctx.modifiedPaths.size,
        ranVerifyCmd: ctx.ranVerifyCmd,
        hasCommandTool: !ctx.readOnly,
        nudgesUsed: ctx.counters.continuationNudges,
        maxNudges,
      });
      if (completion.action !== "nudge") return { action: "pass" };
      ctx.counters.continuationNudges += 1;
      return {
        action: "continue",
        stage: "completion_nudge",
        appendAssistant: ctx.rawContent,
        appendUser: completion.message,
      };
    },
  },
  {
    id: "chat_only_zero_tool",
    run: (ctx) => {
      if (
        !ctx.chatOnly ||
        ctx.readOnly ||
        ctx.noFileTools ||
        ctx.counters.nudged ||
        ctx.steps.length !== 0 ||
        NO_FILE_ACTION_RE.test(ctx.ask || ctx.prompt) ||
        !CHAT_ONLY_FILE_RE.test(ctx.ask || ctx.prompt)
      ) {
        return { action: "pass" };
      }
      ctx.counters.nudged = true;
      return {
        action: "continue",
        stage: "chat_only_zero_tool",
        appendAssistant: ctx.rawContent,
        appendUser:
          "You did not call any tool yet. Do NOT claim the file was updated or invent sandbox:/ links. Actually inspect and update the existing file in your workspace using list_files, read_file, edit_file, write_file, or propose_command now.",
      };
    },
  },
  {
    id: "turbo_bailout",
    run: (ctx) => {
      if (
        !ctx.turbo ||
        ctx.chatOnly ||
        ctx.counters.turboBailoutNudged ||
        ctx.modifiedPaths.size > 0 ||
        ctx.otherRepoEdits.size > 0 ||
        ctx.steps.length === 0 ||
        !TURBO_BAILOUT_RE.test(ctx.rawContent)
      ) {
        return { action: "pass" };
      }
      ctx.counters.turboBailoutNudged = true;
      return {
        action: "continue",
        stage: "turbo_bailout",
        appendAssistant: ctx.rawContent,
        appendUser:
          "You are in Turbo (YOLO) mode with full write and command access, and you edited zero files. Do NOT return recommendations—apply the fix now using edit_file or write_file, run the relevant check with propose_command, and then report what you changed.",
      };
    },
  },
  {
    id: "turbo_plan_continuation",
    run: (ctx) => {
      if (
        !ctx.turbo ||
        ctx.chatOnly ||
        ctx.counters.continuationNudges >= (isSmallOrLocalModel(ctx.lastModel) ? 60 : 500) ||
        ctx.step >= ctx.maxSteps - 4
      ) {
        return { action: "pass" };
      }
      const pendingPlan = ctx.latestPlanSteps.filter(
        (s) => s.status === "pending" || s.status === "in_progress",
      );
      const hasRemainingText =
        (ctx.modifiedPaths.size > 0 || ctx.otherRepoEdits.size > 0) &&
        TURBO_REMAINING_RE.test(ctx.rawContent);
      if (pendingPlan.length === 0 && !hasRemainingText) return { action: "pass" };
      ctx.counters.continuationNudges += 1;
      const todoNames = pendingPlan
        .map((s) => s.title)
        .slice(0, 4)
        .join("; ");
      return {
        action: "continue",
        stage: "turbo_plan_continuation",
        appendAssistant: ctx.rawContent,
        appendUser: todoNames
          ? `Keep executing in Turbo mode—these plan items are still unfinished: ${todoNames}. Complete them and verify before replying.`
          : "Keep executing in Turbo mode—complete the remaining items you listed and verify them before replying.",
      };
    },
  },
];
