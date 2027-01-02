import { evaluateTurnCompletion, isUnfinishedCiReply } from "./pool-agent-intel.js";

/**
 * One Claude Code turn that can be steered. Steering stops the run in progress, then resumes the
 * same Claude session with the new message, so the agent keeps its context and the files it
 * already changed. Claude `-p` cannot take input mid-run, so this is the closest real steer.
 */

export type TurnRun = {
  stopReason: string;
  sessionId?: string | undefined;
  texts: string[];
  /** The tokens the run used, when the CLI reported them. */
  usage?: { inputTokens: number; outputTokens: number } | undefined;
};

type Active = { pending: string[]; interrupt: () => boolean };
let active: Active | null = null;

export function claudeTurnActive(): boolean {
  return active !== null;
}

/**
 * Queue a steer message and stop the current run. Returns false when no Claude turn is running,
 * so the caller can treat the message as a normal prompt.
 */
export function steerClaudeTurn(text: string): boolean {
  if (!active) return false;
  active.pending.push(text);
  active.interrupt();
  return true;
}

const MAX_STEERS_PER_TURN = 500;
const MAX_AUTO_NUDGES = 500;
const TURN_WALL_LIMIT_MS = 12 * 60 * 60 * 1000;

/** True when a reply stopped while external CI checks/builds are still queued, running, or red. */
export function stoppedWaitingOnExternalCi(replyText: string): boolean {
  return isUnfinishedCiReply(replyText);
}

/**
 * Run `prompt`. Each steer that arrives during the turn starts a new run that resumes the
 * session. Returns the last run, which carries the final reply.
 */
export async function runClaudeTurn(
  prompt: string,
  runOnce: (prompt: string, resume?: string) => Promise<TurnRun>,
  interrupt: () => boolean,
  wallLimitMs = TURN_WALL_LIMIT_MS,
  continuePrompt?: (replyText: string) => string | null,
  maxAutoNudges = MAX_AUTO_NUDGES,
): Promise<TurnRun> {
  const state: Active = { pending: [], interrupt };
  active = state;
  let next = prompt;
  let resume: string | undefined;
  let last: TurnRun | null = null;
  // The tokens of every run in the turn, so a steered turn counts all of them.
  const usage = { inputTokens: 0, outputTokens: 0 };
  let sawUsage = false;
  let steersUsed = 0;
  let nudgesUsed = 0;
  const startedAt = Date.now();
  try {
    for (;;) {
      const out = await runOnce(next, resume);
      last = out;
      if (out.usage) {
        usage.inputTokens += out.usage.inputTokens;
        usage.outputTokens += out.usage.outputTokens;
        sawUsage = true;
      }
      if (out.sessionId) resume = out.sessionId;
      let follow = steersUsed < MAX_STEERS_PER_TURN ? state.pending.shift() : undefined;
      if (follow !== undefined) {
        steersUsed += 1;
      } else if (
        resume &&
        Date.now() - startedAt < wallLimitMs &&
        out.stopReason !== "interrupted" &&
        out.stopReason !== "cancelled"
      ) {
        const replyText = out.texts[out.texts.length - 1] || out.texts[0] || "";
        const decision = evaluateTurnCompletion({
          replyText,
          modifiedCount: 0,
          ranVerifyCmd: true,
          hasCommandTool: true,
          nudgesUsed,
          maxNudges: maxAutoNudges,
        });
        if (decision.action === "nudge") {
          nudgesUsed += 1;
          follow = decision.message;
        } else if (continuePrompt && nudgesUsed < maxAutoNudges) {
          const more = continuePrompt(replyText);
          if (more) {
            nudgesUsed += 1;
            follow = more;
          }
        }
      }
      if (follow === undefined) break;
      next = follow;
    }
  } finally {
    active = null;
  }
  if (!last) throw new Error("Claude turn produced no run");
  return sawUsage ? { ...last, usage } : last;
}

/** Test hook: reset module state between tests. */
export function resetClaudeTurnForTests(): void {
  active = null;
}
