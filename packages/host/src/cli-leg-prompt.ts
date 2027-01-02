import type { AcpMedia, AcpTurnResult, PermissionRequest } from "@iris/adapter-acp";
import type { ApprovalLevel } from "./approval-ladder.js";
import type { CliSessionStore } from "./cli-sessions.js";
import type { CliLegSpec } from "./cli-leg-specs.js";
import { eventsFromUpdate } from "./cli-leg-events.js";
import { runCliLegTurn, type CliConfigFor } from "./cli-leg-run.js";
import type { CliRunRecord } from "./cli-run-registry.js";
import { runSupervisedCliTurn } from "./supervisor/cli-supervise.js";
import { CI_MONITORING_POLICY } from "./pool-agent-intel.js";
import { formatUserProfilePrompt, learnFromUserMessage } from "./user-profile.js";

export type CliStreamEvent = { kind: string; at: number; [key: string]: unknown };

export type CliPromptInput = {
  spec: CliLegSpec;
  level: ApprovalLevel;
  /** Re-reads the ladder each permission so Turbo takes effect without restarting the turn. */
  levelNow?: () => ApprovalLevel | Promise<ApprovalLevel>;
  text: string;
  cwd: string;
  /** The chat this prompt belongs to. Each chat resumes its own ACP session. */
  chatKey: string;
  /** A new chat starts a new session instead of resuming the last one. */
  newChat: boolean;
  /** Branch this chat from another chat's session (session/fork) instead of resuming or replaying. */
  branchFromChatKey?: string | null;
  /** With a branch, stop the copied chat after this reply's last message. Null copies the whole chat. */
  branchAtMessageId?: string | null;
  sessions: CliSessionStore;
  configOptions?: Array<{ configId: string; value: string }>;
  configFor?: CliConfigFor;
  /** Audio, video and PDF files for this prompt. Sent only to a leg that accepts them. */
  media?: AcpMedia[];
  askPhone: (summary: string, request: PermissionRequest) => Promise<boolean>;
  /** A CI fix turn: a push, or a call to an outside tool, asks the phone at every level (FU-01). */
  pushGate?: boolean | undefined;
  /** Receives the live-feed events of this turn, as they happen. */
  stream: (event: CliStreamEvent) => void;
  /** Registers the turn's cancel so the phone's Stop can end it. Returns the function that forgets it. */
  trackRun?: (cancel: () => void) => () => void;
  /** Records the turn's process while it runs, so a host that dies mid-run can end it when it starts again. */
  runs?: { add: (record: CliRunRecord) => void; remove: (pid: number) => void };
  /** Enables supervisor restore points, auto-verify, Turbo decider, and Cross-Model Adversary continuation. */
  supervise?: boolean;
  /** When true (plan/ask/review), suppress mutating execution directives. */
  readOnly?: boolean;
  now?: () => number;
};

/**
 * Runs one prompt on a command-line leg and keeps the chat's session for the next prompt.
 * The result is the same shape the Claude leg returns, so the caller reports it the same way.
 */
export async function runCliPrompt(input: CliPromptInput): Promise<AcpTurnResult> {
  const now = input.now ?? Date.now;
  if (input.text) learnFromUserMessage(input.text);
  const profileNote = formatUserProfilePrompt();
  const autoDirective = input.readOnly
    ? "\n\n[Read-Only Mode: Do not edit files, write files, or run mutating commands.]"
    : `\n\n[Relentless Execution Policy: Never stop early, never ask for confirmation on steps the user already requested, and never bounce back with 'Next steps' or 'needs your decision'. Push through every blocker, side task, failing test, build issue, and config mismatch by making the most logical engineering choice from the codebase, fixing it, verifying it, and finishing the entire task end-to-end unless blocked by an external OAuth/2FA/CAPTCHA/payment gate. ${CI_MONITORING_POLICY}]`;
  const enrichedPrompt = `${input.text}${profileNote ? `\n\n${profileNote}` : ""}${autoDirective}`;
  const forkFrom = input.branchFromChatKey
    ? input.sessions.get(input.spec.id, input.branchFromChatKey)
    : null;
  const runSingleRound = async (roundPrompt: string, roundIdx: number): Promise<AcpTurnResult> => {
    const useFork = roundIdx === 0 ? forkFrom : null;
    const resume =
      roundIdx === 0 && (input.newChat || useFork)
        ? null
        : input.sessions.get(input.spec.id, input.chatKey);
    const handle = runCliLegTurn({
      spec: input.spec,
      level: input.level,
      ...(input.levelNow ? { levelNow: input.levelNow } : {}),
      prompt: roundPrompt,
      cwd: input.cwd,
      resumeSessionId: resume,
      forkFromSessionId: useFork,
      forkAtMessageId: roundIdx === 0 ? (input.branchAtMessageId ?? null) : null,
      configOptions: input.configOptions ?? [],
      ...(input.configFor ? { configFor: input.configFor } : {}),
      ...(roundIdx === 0 && input.media?.length ? { media: input.media } : {}),
      askPhone: input.askPhone,
      ...(input.pushGate ? { pushGate: true } : {}),
      onUpdate: (update) => {
        for (const event of eventsFromUpdate(update.update, now())) input.stream(event);
      },
    });
    const untrack = input.trackRun?.(handle.cancel) ?? (() => undefined);
    const pid = handle.pid;
    if (pid !== undefined) {
      input.runs?.add({ pid, leg: input.spec.id, command: input.spec.command, startedAt: now() });
    }
    try {
      const result = await handle.result;
      if (result.canFork !== null) input.sessions.setCanFork(input.spec.id, result.canFork);
      if (result.sessionId) input.sessions.set(input.spec.id, input.chatKey, result.sessionId);
      return result;
    } finally {
      untrack();
      if (pid !== undefined) input.runs?.remove(pid);
    }
  };

  const shouldSupervise = input.supervise ?? !process.env.VITEST;
  if (!shouldSupervise) return runSingleRound(enrichedPrompt, 0);
  return runSupervisedCliTurn({
    legId: input.spec.id,
    level: input.level,
    prompt: enrichedPrompt,
    rawPrompt: input.text,
    cwd: input.cwd,
    runRound: runSingleRound,
    onStream: input.stream,
  });
}
