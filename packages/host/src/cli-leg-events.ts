import type { AgentEvent } from "@iris/adapter-claude";
import { extractAutoReview, formatAutoReviewLabel, type SessionUpdate } from "@iris/adapter-acp";

/**
 * Turns one ACP session update into the live-feed events the phone already shows for Claude Code.
 * Message text is not streamed here: the reply arrives once, at the end, so it is not shown twice.
 */

const VERBS: Record<string, string> = {
  read: "reading",
  search: "searching",
  think: "thinking",
  edit: "editing",
  delete: "removing",
  move: "moving",
  execute: "running",
  fetch: "fetching",
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function eventsFromUpdate(update: SessionUpdate["update"], at: number): AgentEvent[] {
  const kind = str(update.sessionUpdate);
  if (kind === "agent_thought_chunk") {
    const text = str((update.content as { text?: unknown } | undefined)?.text);
    return text ? [{ kind: "thought", part: "thinking", text, at }] : [];
  }
  if (kind === "tool_call") {
    const id = str(update.toolCallId);
    const title = str(update.title) || "tool";
    const toolKind = str(update.kind);
    const ar = extractAutoReview(update);
    const target = ar ? `${title} · ${formatAutoReviewLabel(ar)}` : title;
    return [
      {
        kind: "tool",
        id,
        name: title,
        verb: VERBS[toolKind] ?? "using",
        target,
        at,
      },
    ];
  }
  if (
    kind === "tool_call_update" &&
    (update.status === "completed" || update.status === "failed")
  ) {
    const ar = extractAutoReview(update);
    return [
      {
        kind: "result",
        id: str(update.toolCallId),
        ok: update.status === "completed",
        text: ar ? formatAutoReviewLabel(ar) : "",
        at,
      },
    ];
  }
  return [];
}
