/**
 * Feed overflow digest (S87-12): collapses events past the read cap into one line per actor.
 * Uses `JUDGE_MODEL` when injected/available; falls back deterministically on judge failure.
 */
import type { FeedEvent } from "./feed-log.js";

export type FeedJudgeFn = (prompt: string, model: string) => Promise<string>;
export const FEED_JUDGE_MODEL = process.env.IRIS_JUDGE_MODEL || "judge-fast";

/** Deterministic one-line-per-actor fallback digest. */
export function deterministicActorDigest(events: readonly FeedEvent[]): string {
  const byActor = new Map<string, { count: number; kinds: Set<string>; actorKind: string }>();
  for (const ev of events) {
    const prev = byActor.get(ev.actor) ?? {
      count: 0,
      kinds: new Set<string>(),
      actorKind: ev.actorKind,
    };
    prev.count += 1;
    prev.kinds.add(ev.kind);
    byActor.set(ev.actor, prev);
  }
  return [...byActor.entries()]
    .map(
      ([actor, info]) =>
        `- ${actor} [${info.actorKind}] digest: ${info.count} event(s) (${[...info.kinds].join(", ")})`,
    )
    .join("\n");
}

/** Collapse overflow events into one line per actor via JUDGE_MODEL, failing soft to deterministic lines. */
export async function digestFeedOverflow(
  events: readonly FeedEvent[],
  judge?: FeedJudgeFn,
  model = FEED_JUDGE_MODEL,
): Promise<string> {
  if (events.length === 0) return "";
  const fallback = deterministicActorDigest(events);
  if (!judge) return fallback;
  try {
    const prompt =
      `Summarize these ${events.length} older activity events as exactly one short line per actor:\n` +
      events.map((e) => `${e.actor} [${e.actorKind}] ${e.kind}: ${e.summary}`).join("\n");
    const out = (await judge(prompt, model)).trim();
    return out || fallback;
  } catch {
    return fallback;
  }
}
