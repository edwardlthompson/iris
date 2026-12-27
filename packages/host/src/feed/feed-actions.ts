/**
 * Feed comments as turns & quick-action dispatch (S87-14).
 * Routes `feed_comment` to the item's actor carrying `feedItemId`; resolves approvals within the
 * 30-minute bot approval expiry; never creates routines from comments.
 */
import { BOT_APPROVAL_TIMEOUT_MS } from "../approvals.js";
import type { FeedEvent } from "./feed-log.js";

export type FeedQuickAction = "approve" | "deny" | "run-now" | "retry-model" | "open-thread";

export type FeedActionDeps = {
  now?: number | undefined;
  settleApproval: (approvalId: string, decision: string) => boolean;
  runRoutineNow: (routineId: string) => Promise<void> | void;
  retryModel: (actor: string, feedItemId: string) => Promise<void> | void;
  openThread: (actor: string, feedItemId: string) => void;
  routeTurn: (turn: {
    feedItemId: string;
    actor: string;
    text: string;
    target: "repo-bot" | "bot";
  }) => Promise<void> | void;
};

export type FeedCommentResult =
  | { ok: true; mode: "approval"; decision: "Allow" | "Deny"; feedItemId: string }
  | { ok: true; mode: "turn"; feedItemId: string; target: "repo-bot" | "bot"; actor: string }
  | { ok: false; error: string };

const ALLOW_RE = /^\s*(?:allow|approve|yes|ok|lgtm)\b/i;
const DENY_RE = /^\s*(?:deny|reject|no|stop)\b/i;

/** Route a `feed_comment` onto the item's actor; approvals honour the 30-minute expiry window. */
export async function handleFeedComment(
  item: FeedEvent,
  text: string,
  deps: FeedActionDeps,
): Promise<FeedCommentResult> {
  const feedItemId = item.hash;
  const body = String(text ?? "").trim();
  if (!body) return { ok: false, error: "Comment text is empty." };

  if (item.kind === "approval.requested") {
    const now = deps.now ?? Date.now();
    if (now - item.ts > BOT_APPROVAL_TIMEOUT_MS) {
      return { ok: false, error: "Approval expired (30-minute limit)." };
    }
    const approvalId = item.refs[0] ?? feedItemId;
    const decision: "Allow" | "Deny" = DENY_RE.test(body)
      ? "Deny"
      : ALLOW_RE.test(body)
        ? "Allow"
        : "Deny";
    const settled = deps.settleApproval(approvalId, decision);
    if (!settled) return { ok: false, error: "Approval is no longer pending." };
    return { ok: true, mode: "approval", decision, feedItemId };
  }

  // Per Section 6 default: `code.*` comments reach the repo bot first, never the CLI leg directly.
  const target: "repo-bot" | "bot" = item.kind.startsWith("code.") ? "repo-bot" : "bot";
  // Commenting on a routine routes a turn to its actor and MUST NOT create a new routine.
  await deps.routeTurn({ feedItemId, actor: item.actor, text: body, target });
  return { ok: true, mode: "turn", feedItemId, target, actor: item.actor };
}

/** Dispatch one of the five feed quick actions to the existing host route. */
export async function dispatchFeedQuickAction(
  action: FeedQuickAction,
  item: FeedEvent,
  deps: FeedActionDeps,
): Promise<{ ok: boolean; error?: string }> {
  const ref = item.refs[0] ?? item.hash;
  if (action === "approve" || action === "deny") {
    const now = deps.now ?? Date.now();
    if (now - item.ts > BOT_APPROVAL_TIMEOUT_MS) {
      return { ok: false, error: "Approval expired (30-minute limit)." };
    }
    const ok = deps.settleApproval(ref, action === "approve" ? "Allow" : "Deny");
    return ok ? { ok: true } : { ok: false, error: "Approval is no longer pending." };
  }
  if (action === "run-now") {
    await deps.runRoutineNow(ref);
    return { ok: true };
  }
  if (action === "retry-model") {
    await deps.retryModel(item.actor, item.hash);
    return { ok: true };
  }
  deps.openThread(item.actor, item.hash);
  return { ok: true };
}
