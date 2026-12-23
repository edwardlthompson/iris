/**
 * Pinned `<working_state>` scratchpad (<= 400 tokens), relevance-scored tool
 * result ranking for compaction, and 6-step `making_progress` stall `noul` gate (#105).
 */

import type { RequirementItem } from "./requirements.js";
import { SystemOneClient } from "./systemone.js";

export const WORKING_STATE_MAX_CHARS = 1_600; // ~400 tokens
export const STALL_CHECK_INTERVAL = 6;
export const STALL_PROGRESS_THRESHOLD = 0.4;

export function buildPinnedWorkingState(opts: {
  checklist: readonly RequirementItem[];
  modifiedPaths: ReadonlySet<string>;
  lastVerifySummary?: string | undefined;
  deadEnds?: readonly string[] | undefined;
}): string {
  const lines: string[] = ["<working_state>"];
  if (opts.checklist.length > 0) {
    const pending = opts.checklist.filter((r) => r.status !== "met" && r.status !== "deferred");
    const items = opts.checklist
      .slice(0, 12)
      .map((r) => `${r.id}[${r.status}]: ${r.text.slice(0, 72)}`)
      .join(" | ");
    lines.push(
      `Checklist (${opts.checklist.length - pending.length}/${opts.checklist.length} done): ${items}`,
    );
    if (pending.length > 0) {
      lines.push(`Still pending: ${pending.map((r) => r.id).join(", ")}`);
    }
  }
  lines.push(
    opts.modifiedPaths.size > 0
      ? `Modified (${opts.modifiedPaths.size}): ${[...opts.modifiedPaths].slice(0, 12).join(", ")}`
      : "Modified: none yet",
  );
  if (opts.lastVerifySummary) {
    lines.push(`Last verify: ${opts.lastVerifySummary.slice(0, 180)}`);
  }
  if (opts.deadEnds && opts.deadEnds.length > 0) {
    lines.push(`Avoid dead-ends: ${opts.deadEnds.slice(-3).join(" ; ").slice(0, 360)}`);
  }
  const inner = lines.join("\n").slice(0, WORKING_STATE_MAX_CHARS - 20);
  return `${inner}\n</working_state>`;
}

/**
 * Score a tool message's relevance in [0, 100] so compaction elides low-value
 * exploratory dumps BEFORE active modified-file reads or error diagnostics.
 */
export function scoreToolResultRelevance(
  content: string,
  activePaths: ReadonlySet<string> = new Set(),
): number {
  const text = String(content || "");
  let score = 20;
  if (
    /^(?:Edit failed:|Command failed:|⚠|Rejected:)/m.test(text) ||
    /error TS\d+|AssertionError|FAIL\s/i.test(text)
  ) {
    score += 45;
  }
  for (const p of activePaths) {
    const norm = p.replace(/\\/g, "/");
    const base = norm.split("/").pop() ?? norm;
    if ((norm && text.includes(norm)) || (base.length >= 4 && text.includes(base))) {
      score += 35;
      break;
    }
  }
  if (text.length > 8_000) score -= 15;
  return Math.max(0, Math.min(100, score));
}

/**
 * Every 6 steps, evaluate calibrated `making_progress` (`noul`) so stalled loops
 * receive an explicit pivot nudge before burning the step budget.
 */
export async function evaluateMidTurnStallGate(opts: {
  step: number;
  recentSteps: readonly string[];
  modifiedCount: number;
  consecutiveReadSteps: number;
  requirementCount?: number | undefined;
  systemOne?: SystemOneClient;
}): Promise<{ stalled: boolean; probability: number; guidance: string }> {
  if (opts.step <= 0 || opts.step % STALL_CHECK_INTERVAL !== 0) {
    return { stalled: false, probability: 1, guidance: "" };
  }
  const reqCount = Math.max(1, opts.requirementCount ?? 1);
  // Multi-requirement tasks legitimately inspect several files across modules before editing.
  const minReadBeforeStall = Math.min(18, Math.max(STALL_CHECK_INTERVAL, reqCount * 2));
  const tail = opts.recentSteps.slice(-STALL_CHECK_INTERVAL);
  const uniqueTail = new Set(tail.map((s) => s.trim().toLowerCase())).size;
  const exploringDistinct = reqCount >= 2 && tail.length > 0 && uniqueTail === tail.length;
  const client = opts.systemOne ?? new SystemOneClient();
  const res = await client.evaluate({
    state: `Step ${opts.step}. Requirements: ${reqCount}. Modified files so far: ${opts.modifiedCount}. Consecutive read-only steps: ${opts.consecutiveReadSteps} (allowance ${minReadBeforeStall}).\nRecent steps:\n${tail.join("\n")}`,
    questions: [
      {
        id: "making_progress",
        type: "noul",
        prompt:
          "Is the agent making concrete forward progress toward completing and verifying the task rather than spinning in repetitive reads or failing edits?",
      },
    ],
  });
  const ans = res.answers.making_progress;
  let prob = ans?.type === "noul" ? ans.probability : 0.75;
  if (opts.consecutiveReadSteps >= minReadBeforeStall && opts.modifiedCount === 0) {
    prob = Math.min(prob, 0.3);
  } else if (exploringDistinct && opts.consecutiveReadSteps < minReadBeforeStall) {
    return { stalled: false, probability: Math.max(prob, 0.6), guidance: "" };
  }
  if (prob >= STALL_PROGRESS_THRESHOLD) {
    return { stalled: false, probability: prob, guidance: "" };
  }
  return {
    stalled: true,
    probability: prob,
    guidance: `[Supervisor Stall Check at step ${opts.step}: progress probability ${(prob * 100).toFixed(0)}% < 40%]. Stop repeating exploratory reads or failed patches—formulate a direct minimal edit on the target file now, or run the failing test once to isolate the exact line.`,
  };
}
