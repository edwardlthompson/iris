/**
 * Feed post budgets, notify rate-cap, mute filter, and startup retention pruning (S87-15).
 * Defaults: 12/hr & 60/day per actor (coalescing past limit), 6/hr notify, 90 days / 200,000 items.
 */
import type { FeedEvent } from "./feed-log.js";

export const FEED_ACTOR_HOURLY_CAP = 12;
export const FEED_ACTOR_DAILY_CAP = 60;
export const FEED_NOTIFY_HOURLY_CAP = 6;
export const FEED_RETENTION_DAYS = 90;
export const FEED_RETENTION_MAX_ITEMS = 200_000;
export const FEED_MUTE_STORAGE_KEY = "iris.feedMute";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

export type FeedMutePrefs = {
  actors: string[];
  kinds: string[];
};

export type BudgetDecision = {
  event: FeedEvent;
  coalesced: boolean;
  demotedNotify: boolean;
};

/**
 * Apply per-actor post budget (12/hr & 60/day coalescing) and global notify cap (6/hr).
 * On the 12th item in an hour (or 61st in a day), coalesces into a quiet hourly digest entry.
 * On the 7th notify within an hour, demotes interrupt from `notify` to `badge`.
 */
export function applyFeedBudget(
  incoming: FeedEvent,
  recentEvents: readonly FeedEvent[],
  now = incoming.ts,
): BudgetDecision {
  const actorHourCount = recentEvents.filter(
    (e) => e.actor === incoming.actor && now - e.ts <= HOUR_MS && e.ts <= now,
  ).length;
  const actorDayCount = recentEvents.filter(
    (e) => e.actor === incoming.actor && now - e.ts <= DAY_MS && e.ts <= now,
  ).length;
  const notifyHourCount = recentEvents.filter(
    (e) => e.interrupt === "notify" && now - e.ts <= HOUR_MS && e.ts <= now,
  ).length;

  let event: FeedEvent = { ...incoming };
  let coalesced = false;
  let demotedNotify = false;

  if (actorHourCount >= FEED_ACTOR_HOURLY_CAP - 1 || actorDayCount >= FEED_ACTOR_DAILY_CAP) {
    coalesced = true;
    event = {
      ...event,
      interrupt: "silent",
      summary:
        `${incoming.actor} coalesced activity (${actorHourCount + 1}/hr, ${actorDayCount + 1}/day): ${incoming.summary}`.slice(
          0,
          180,
        ),
    };
  }

  if (event.interrupt === "notify" && notifyHourCount >= FEED_NOTIFY_HOURLY_CAP) {
    demotedNotify = true;
    event = { ...event, interrupt: "badge" };
  }

  return { event, coalesced, demotedNotify };
}

/** True when an event is muted by actor or kind on this device (`iris.feedMute`). */
export function isFeedEventMuted(
  ev: Pick<FeedEvent, "actor" | "kind">,
  mute: Partial<FeedMutePrefs> | null | undefined,
): boolean {
  const actors = new Set((mute?.actors ?? []).map((a) => a.toLowerCase()));
  const kinds = new Set((mute?.kinds ?? []).map((k) => k.toLowerCase()));
  return actors.has(ev.actor.toLowerCase()) || kinds.has(ev.kind.toLowerCase());
}

/** Keep only events within 90 days and at most the newest 200,000 items. */
export function pruneFeedEvents(
  events: readonly FeedEvent[],
  opts: {
    now?: number | undefined;
    maxDays?: number | undefined;
    maxItems?: number | undefined;
  } = {},
): FeedEvent[] {
  const now = opts.now ?? Date.now();
  const maxDays = opts.maxDays ?? FEED_RETENTION_DAYS;
  const maxItems = opts.maxItems ?? FEED_RETENTION_MAX_ITEMS;
  const cutoff = now - maxDays * DAY_MS;
  const fresh = events.filter((e) => e.ts >= cutoff).sort((a, b) => a.ts - b.ts || a.seq - b.seq);
  return fresh.length > maxItems ? fresh.slice(fresh.length - maxItems) : fresh;
}
