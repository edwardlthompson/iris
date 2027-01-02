/**
 * CLI Leg Supervisor Wrapper (#104).
 * Wraps Claude Code, Codex, Antigravity, Grok, and Cursor CLI turns with
 * per-turn git restore points, deletion/shrinkage auto-restore, scoped auto-verify,
 * Turbo autonomous question answering, Cross-Model Adversary review, and
 * same-session ACP continuation (max 4 rounds).
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { AcpTurnResult } from "@iris/adapter-acp";
import type { ApprovalLevel } from "../approval-ladder.js";
import { isContextualHumanGate } from "../pool-agent-intel.js";
import { countOpenAgentRows, isBuildPlanRequest } from "../pool-build-plan.js";
import type { GuardEntry } from "../pool-guard-evidence.js";
import { runAutoVerify } from "../pool-verify.js";
import { runCrossModelAdversaryGate, type AdversaryReceipt } from "./adversary.js";
import { buildGroundTruthAuditPacket } from "./audit-packet.js";
import { advanceGreenRatchet, createTurnCheckpoint, type TurnCheckpoint } from "./checkpoint.js";
import { decideUserQuestion } from "./decider.js";
import { inspectAndRestoreDeletions } from "./deletions.js";
import { extractRequirementsChecklist, type RequirementItem } from "./requirements.js";
import type { SystemOneClient } from "./systemone.js";

const execGit = promisify(execFile);
export const MAX_CLI_SUPERVISOR_ROUNDS = 4;
/** Effectively unlimited rounds on Build Plan runs; stops when board clears, user stops, or genuine dead stall hits. */
export const MAX_CLI_BUILD_PLAN_ROUNDS = Number.MAX_SAFE_INTEGER;
/** Consecutive rounds with ZERO checkbox drop AND ZERO code/file changes before concluding remaining rows are blocked. */
export const MAX_CLI_BOARD_STALLS = 8;

async function boardProgressSig(cwd: string, baseRef?: string): Promise<string> {
  try {
    const diffArgs = baseRef ? ["diff", baseRef] : ["diff"];
    const [{ stdout: diff }, { stdout: untracked }] = await Promise.all([
      execGit("git", diffArgs, {
        cwd,
        windowsHide: true,
        timeout: 15_000,
        maxBuffer: 20 * 1024 * 1024,
      }),
      execGit("git", ["ls-files", "--others", "--exclude-standard"], {
        cwd,
        windowsHide: true,
        timeout: 10_000,
        maxBuffer: 4 * 1024 * 1024,
      }),
    ]);
    return createHash("sha256").update(diff).update("\0").update(untracked).digest("hex");
  } catch {
    return `${Date.now()}`;
  }
}

const CLI_QUESTION_TAIL_RE =
  /(?:would you like me to|should i proceed|which option|do you want me to|please choose|shall i)\b[\s\S]{0,240}\?\s*$/i;

async function listModifiedSinceRef(cwd: string, ref: string): Promise<string[]> {
  try {
    const [{ stdout: tracked }, { stdout: untracked }] = await Promise.all([
      execGit("git", ["diff", "--name-only", ref], { cwd, windowsHide: true, timeout: 6_000 }),
      execGit("git", ["ls-files", "--others", "--exclude-standard"], {
        cwd,
        windowsHide: true,
        timeout: 6_000,
      }),
    ]);
    return [
      ...new Set(
        [...tracked.split(/\r?\n/), ...untracked.split(/\r?\n/)]
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
  } catch {
    return [];
  }
}

export type CliSuperviseOptions = {
  legId: string;
  authorModel?: string;
  level: ApprovalLevel;
  prompt: string;
  /** Un-enriched user prompt for Build Plan detection (avoids matching policy directives). */
  rawPrompt?: string | undefined;
  cwd: string;
  turnId?: string;
  jevApiKey?: string;
  runRound: (roundPrompt: string, roundIndex: number) => Promise<AcpTurnResult>;
  verify?: (
    paths: string[],
    root: string,
  ) => Promise<{ ran: boolean; ok: boolean; command: string | null; output: string }>;
  systemOne?: SystemOneClient;
  poolModels?: readonly string[];
  onStream?: (event: { kind: string; at: number; [key: string]: unknown }) => void;
};

export async function runSupervisedCliTurn(opts: CliSuperviseOptions): Promise<
  AcpTurnResult & {
    turnCheckpoint?: TurnCheckpoint | null | undefined;
    checklist?: RequirementItem[] | undefined;
    proofReceipt?: AdversaryReceipt | undefined;
    roundsRun: number;
  }
> {
  const cp = await createTurnCheckpoint(
    opts.cwd,
    opts.turnId || `${opts.legId}-${Date.now()}`,
  ).catch(() => null);
  const userAsk = opts.rawPrompt ?? opts.prompt;
  const checklist = extractRequirementsChecklist(userAsk);
  const verifyFn = opts.verify ?? runAutoVerify;
  const guardLedger: GuardEntry[] = [];
  let adversaryRound = 0;
  let adversarySpentUsd = 0;
  let lastReceipt: AdversaryReceipt | undefined;
  let nextPrompt = opts.prompt;
  let lastResult!: AcpTurnResult;
  let roundsRun = 0;

  const isBoardRun = isBuildPlanRequest(userAsk);
  const maxRounds = isBoardRun ? MAX_CLI_BUILD_PLAN_ROUNDS : MAX_CLI_SUPERVISOR_ROUNDS;
  let prevOpenRows: number | undefined;
  let prevWorkSig: string | undefined;
  let boardStalls = 0;

  for (let round = 0; round < maxRounds; round += 1) {
    roundsRun += 1;
    lastResult = await opts.runRound(nextPrompt, round);
    if (lastResult.stopReason !== "end_turn" || round >= maxRounds - 1) break;

    const modified = cp ? await listModifiedSinceRef(opts.cwd, cp.baseRef) : [];
    if (cp) {
      const delReport = await inspectAndRestoreDeletions({
        repoRoot: opts.cwd,
        baseRef: cp.baseRef,
        brief: opts.prompt,
        candidatePaths: modified,
      });
      if (delReport.message) {
        opts.onStream?.({ kind: "note", at: Date.now(), text: delReport.message });
        nextPrompt = delReport.message;
        continue;
      }
    }

    if (modified.length > 0) {
      const vr = await verifyFn(modified, opts.cwd);
      if (vr.ran && vr.command) {
        guardLedger.push({
          seq: guardLedger.length + 1,
          kind: "command",
          name: "auto_verify",
          command: vr.command,
          ok: vr.ok,
          output: vr.output,
        });
      }
      if (vr.ran && !vr.ok) {
        opts.onStream?.({
          kind: "note",
          at: Date.now(),
          text: `CLI auto-verify failed (${vr.command}); continuing session…`,
        });
        nextPrompt = `Auto-verification (${vr.command}) failed on your changes:\n${vr.output.slice(0, 2500)}\n\nFix the errors and verify again.`;
        continue;
      }
      if (vr.ran && vr.ok && cp) await advanceGreenRatchet(cp).catch(() => false);
    }

    if (
      opts.level === "turbo" &&
      CLI_QUESTION_TAIL_RE.test(lastResult.text) &&
      !isContextualHumanGate(lastResult.text)
    ) {
      const decided = await decideUserQuestion({
        repoRoot: opts.cwd,
        turnId: cp?.turnId ?? null,
        question: lastResult.text.slice(-300),
        choices: [
          "Apply recommended FOSS-clean approach and verify",
          "Keep minimal conservative change and verify",
        ],
        turbo: true,
        systemOne: opts.systemOne,
      });
      opts.onStream?.({ kind: "turbo_decision", at: Date.now(), decision: decided.record });
      nextPrompt = `${decided.resultText} Complete the implementation and verification now.`;
      continue;
    }

    if (modified.length > 0) {
      const packet = await buildGroundTruthAuditPacket({
        repoRoot: opts.cwd,
        baseRef: cp?.baseRef,
        checklist,
        modifiedPaths: new Set(modified),
        guardLedger,
        workerClaim: lastResult.text,
      });
      lastReceipt = await runCrossModelAdversaryGate({
        repoRoot: opts.cwd,
        packet,
        authorModel: opts.authorModel || opts.legId,
        round: adversaryRound,
        systemOne: opts.systemOne,
        jevApiKey: opts.jevApiKey,
        poolModels: opts.poolModels,
        spentUsd: adversarySpentUsd,
      });
      adversaryRound += 1;
      adversarySpentUsd += lastReceipt.costUsd;
      opts.onStream?.({
        kind: "proof_receipt",
        at: Date.now(),
        receipt: lastReceipt,
        checklist,
        turnId: cp?.turnId ?? null,
      });
      if (!lastReceipt.approved) {
        nextPrompt = `Cross-Model Adversary (${lastReceipt.reviewerModel}) found ground-truth gaps:\n${lastReceipt.objections.map((o) => `- [${o.reqId}] ${o.reason}`).join("\n")}\n\nFix these gaps and re-verify before finishing.`;
        continue;
      }
    }

    // Relentless Build Plan continuation for ACP CLI legs (Antigravity, Cursor, Grok, Codex).
    // Counts a stall ONLY when neither open [AGENT] rows dropped NOR any file on disk changed in that round.
    if (isBoardRun && opts.level !== "ask") {
      const boardFile = join(opts.cwd, "BUILD_PLAN.md");
      if (existsSync(boardFile)) {
        try {
          const openRows = countOpenAgentRows(readFileSync(boardFile, "utf8"), userAsk);
          if (openRows > 0) {
            const workSig = await boardProgressSig(opts.cwd, cp?.baseRef);
            const madeCodeProgress = prevWorkSig !== undefined && workSig !== prevWorkSig;
            const madeBoardProgress = prevOpenRows !== undefined && openRows < prevOpenRows;
            if (prevOpenRows !== undefined && !madeBoardProgress && !madeCodeProgress) {
              boardStalls += 1;
            } else {
              boardStalls = 0;
            }
            if (boardStalls < MAX_CLI_BOARD_STALLS) {
              prevOpenRows = openRows;
              prevWorkSig = workSig;
              opts.onStream?.({
                kind: "note",
                at: Date.now(),
                text: `BUILD_PLAN.md still has ${openRows} open [AGENT] item(s); continuing ACP session (round ${round + 2}${boardStalls > 0 ? `, idle ${boardStalls}/${MAX_CLI_BOARD_STALLS}` : ""})…`,
              });
              nextPrompt = `DO NOT STOP YET: ${openRows} open [AGENT] item(s) remain in BUILD_PLAN.md. Continue completing and verifying the next actionable items now without summarizing or asking; leave [HUMAN]/[ADB]/[AUTO] rows and genuine hardware/external blockers untouched (only stop if every remaining row is strictly blocked on missing hardware, keys, or human input). Change a row from 🔲 to ✅ only with real test/command evidence.`;
              continue;
            }
            opts.onStream?.({
              kind: "note",
              at: Date.now(),
              text: `Stopped Build Plan loop after ${MAX_CLI_BOARD_STALLS} consecutive rounds with no file edits and no row check-offs (${openRows} open [AGENT] item(s) remain).`,
            });
          }
        } catch {
          /* unreadable board does not abort the turn */
        }
      }
    }
    break;
  }

  return { ...lastResult, turnCheckpoint: cp, checklist, proofReceipt: lastReceipt, roundsRun };
}
