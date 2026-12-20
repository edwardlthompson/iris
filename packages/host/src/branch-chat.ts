import type { CliLegId } from "./cli-leg-specs.js";
import type { CliSessionStore } from "./cli-sessions.js";

/** The command-line legs the phone may offer "branch this chat" on: only ones that advertised session/fork. */
export function branchCaps(
  sessions: Pick<CliSessionStore, "canFork">,
  legs: readonly CliLegId[],
): Record<string, boolean> {
  const caps: Record<string, boolean> = {};
  for (const leg of legs) caps[leg] = sessions.canFork(leg) === true;
  return caps;
}

/** The message id a branch stops after, from the phone. Anything that is not a short id is no id, so the branch copies the whole chat. */
export function branchAtMessageId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return id.length > 0 && id.length <= 200 ? id : null;
}

export type BranchPlan = { ok: true; fromChatKey: string } | { ok: false; reason: string };

/** Decides whether a chat can be branched on this leg. A leg that has not advertised fork is refused. */
export function planBranch(
  sessions: Pick<CliSessionStore, "canFork" | "get">,
  leg: string,
  chatKey: string,
): BranchPlan {
  if (sessions.canFork(leg) !== true) {
    return { ok: false, reason: "This agent cannot branch a chat." };
  }
  if (!sessions.get(leg, chatKey)) {
    return { ok: false, reason: "Send a message in this chat first, then branch it." };
  }
  return { ok: true, fromChatKey: chatKey };
}
