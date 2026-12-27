/**
 * Canonical feed producer helpers & kind table (S87-11).
 * Strips tool bodies/fenced blocks so summaries stay compact (<=180 chars) and never leak tool output.
 */
import { emitFeedEvent, FEED_SUMMARY_MAX, type FeedEvent } from "./feed-log.js";

export type FeedProducerKind =
  | "code.turn_end"
  | "code.stopped"
  | "bot.turn_end"
  | "routine.ran"
  | "media.image_done"
  | "approval.requested"
  | "approval.settled";

export const FEED_KIND_META: Record<
  FeedProducerKind,
  {
    actorKind: "web" | "bot" | "owner" | "system";
    interrupt: "silent" | "badge" | "notify" | "urgent";
  }
> = {
  "code.turn_end": { actorKind: "bot", interrupt: "badge" },
  "code.stopped": { actorKind: "owner", interrupt: "silent" },
  "bot.turn_end": { actorKind: "bot", interrupt: "badge" },
  "routine.ran": { actorKind: "system", interrupt: "badge" },
  "media.image_done": { actorKind: "bot", interrupt: "silent" },
  "approval.requested": { actorKind: "system", interrupt: "notify" },
  "approval.settled": { actorKind: "owner", interrupt: "silent" },
};

/** Remove code fences, tool XML/JSON dumps, and collapse whitespace to <=180 chars. */
export function sanitizeFeedSummary(raw: string, fallback = "Activity updated."): string {
  const cleaned = String(raw ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(
      /<(?:tool_call|tool_result|function_calls?)[^>]*>[\s\S]*?<\/(?:tool_call|tool_result|function_calls?)>/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  const text = cleaned || fallback;
  return text.length > FEED_SUMMARY_MAX ? `${text.slice(0, FEED_SUMMARY_MAX - 1)}…` : text;
}

export function emitProducerEvent(
  kind: FeedProducerKind,
  opts: {
    actor: string;
    summary: string;
    repo?: string | null | undefined;
    refs?: string[] | undefined;
    interrupt?: "silent" | "badge" | "notify" | "urgent" | undefined;
    payload?: Record<string, unknown> | undefined;
    dir?: string | undefined;
  },
): FeedEvent | null {
  const meta = FEED_KIND_META[kind];
  return emitFeedEvent(
    {
      kind,
      actor: opts.actor.trim() || "system",
      actorKind: meta.actorKind,
      repo: opts.repo ?? null,
      refs: opts.refs ?? [],
      interrupt: opts.interrupt ?? meta.interrupt,
      summary: sanitizeFeedSummary(opts.summary, kind),
      payload: opts.payload ?? {},
    },
    opts.dir ? { dir: opts.dir } : undefined,
  );
}
