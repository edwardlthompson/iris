import { evaluateTurnCompletion } from "./pool-agent-intel.js";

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

const MAX_STEERS_PER_TURN = 20;
const MAX_AUTO_NUDGES = 2;
const TURN_WALL_LIMIT_MS = 60 * 60 * 1000;

/** Never auto-nudge Claude back in when it cleanly stopped waiting on queued/pending external CI or PR conflicts. */
export function stoppedWaitingOnExternalCi(replyText: string): boolean {
  const s = String(replyText || "");
  return (
    /\b(?:checks?|ci|runners?|workflows?|builds?)\s+(?:are|is|remain|still)\s+(?:pending|queued|running|in progress)\b/i.test(
      s,
    ) ||
    /\bstopped\s+(?:before|waiting)[^.]{0,120}\b(?:queued|pending|ci|checks?|runners?)\b/i.test(s)
  );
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
): Promise<TurnRun> {
  const state: Active = { pending: [], interrupt };
  active = state;
  let next = prompt;
  let resume: string | undefined;
  let last: TurnRun | null = null;
  // The tokens of every run in the turn, so a steered turn counts all of them.
  const usage = { inputTokens: 0, outputTokens: 0 };
  let sawUsage = false;
  let nudgesUsed = 0;
  const startedAt = Date.now();
  try {
    for (let i = 0; i <= MAX_STEERS_PER_TURN; i += 1) {
      const out = await runOnce(next, resume);
      last = out;
      if (out.usage) {
        usage.inputTokens += out.usage.inputTokens;
        usage.outputTokens += out.usage.outputTokens;
        sawUsage = true;
      }
      if (out.sessionId) resume = out.sessionId;
      let follow = state.pending.shift();
      const withinWall = Date.now() - startedAt < wallLimitMs;
      if (
        follow === undefined &&
        resume &&
        withinWall &&
        out.stopReason !== "interrupted" &&
        out.stopReason !== "cancelled"
      ) {
        const replyText = out.texts[out.texts.length - 1] || out.texts[0] || "";
        if (!stoppedWaitingOnExternalCi(replyText)) {
          const decision = evaluateTurnCompletion({
            replyText,
            modifiedCount: 0,
            ranVerifyCmd: true,
            hasCommandTool: true,
            nudgesUsed,
            maxNudges: MAX_AUTO_NUDGES,
          });
          if (decision.action === "nudge") {
            nudgesUsed += 1;
            follow = decision.message;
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
