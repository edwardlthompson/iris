/**
 * Feed read model & cursor pagination (S87-12).
 * `feedPage` returns stable newest-first pages; `feedRead` enforces <=40 lines and <=2,500 chars.
 */
import { readFeedEvents, type FeedEvent } from "./feed-log.js";
import { digestFeedOverflow, type FeedJudgeFn } from "./feed-digest.js";

export const FEED_READ_MAX_LINES = 40;
export const FEED_READ_MAX_CHARS = 2500;

export type FeedPage = {
  items: FeedEvent[];
  nextCursor: string | null;
  total: number;
  unreadCount?: number;
};

/** Count feed items strictly newer than `lastReadAt`. */
export function unreadFeedCount(
  lastReadAt = 0,
  opts: { events?: readonly FeedEvent[] | undefined; dir?: string | undefined } = {},
): number {
  const floor = Math.max(0, Math.trunc(Number(lastReadAt) || 0));
  const all = opts.events ?? readFeedEvents(opts.dir);
  let count = 0;
  for (const ev of all) {
    if (Number.isFinite(ev.ts) && ev.ts > floor) count += 1;
  }
  return count;
}

function encodeCursor(ev: FeedEvent): string {
  return `${ev.ts}:${ev.seq}`;
}

function decodeCursor(cursor: string | null | undefined): { ts: number; seq: number } | null {
  if (!cursor) return null;
  const m = /^(\d+):(\d+)$/.exec(String(cursor).trim());
  if (!m) return null;
  return { ts: Number(m[1]), seq: Number(m[2]) };
}

/** Return one newest-first page using a stable `<ts>:<seq>` cursor. */
export function feedPage(
  opts: {
    events?: readonly FeedEvent[] | undefined;
    dir?: string | undefined;
    cursor?: string | null | undefined;
    limit?: number | undefined;
  } = {},
): FeedPage {
  const all = [...(opts.events ?? readFeedEvents(opts.dir))].sort(
    (a, b) => b.ts - a.ts || b.seq - a.seq,
  );
  const limit = Math.max(1, Math.min(200, opts.limit ?? 30));
  const cur = decodeCursor(opts.cursor);
  const filtered = cur
    ? all.filter((e) => e.ts < cur.ts || (e.ts === cur.ts && e.seq < cur.seq))
    : all;
  const items = filtered.slice(0, limit);
  const hasMore = filtered.length > items.length;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor(last) : null,
    total: all.length,
  };
}

export function formatFeedLine(ev: FeedEvent): string {
  return `- ${ev.actor} [${ev.actorKind}] ${ev.kind}: ${ev.summary}`;
}

/** Render newest-first feed lines capped strictly at 40 lines / 2,500 chars, digesting overflow. */
export async function feedRead(
  opts: {
    events?: readonly FeedEvent[] | undefined;
    dir?: string | undefined;
    maxLines?: number | undefined;
    maxChars?: number | undefined;
    judge?: FeedJudgeFn | undefined;
  } = {},
): Promise<{ text: string; linesShown: number; overflowCount: number; digested: boolean }> {
  const maxLines = Math.min(FEED_READ_MAX_LINES, opts.maxLines ?? FEED_READ_MAX_LINES);
  const maxChars = Math.min(FEED_READ_MAX_CHARS, opts.maxChars ?? FEED_READ_MAX_CHARS);
  const sorted = [...(opts.events ?? readFeedEvents(opts.dir))].sort(
    (a, b) => b.ts - a.ts || b.seq - a.seq,
  );
  if (sorted.length === 0) return { text: "", linesShown: 0, overflowCount: 0, digested: false };

  const kept: string[] = [];
  let used = 0;
  let overflowStart = sorted.length;
  for (let i = 0; i < sorted.length; i += 1) {
    const line = formatFeedLine(sorted[i]!);
    const nextLen = kept.length === 0 ? line.length : used + 1 + line.length;
    if (kept.length >= maxLines || nextLen > maxChars) {
      overflowStart = i;
      break;
    }
    kept.push(line);
    used = nextLen;
  }

  const overflow = sorted.slice(overflowStart);
  if (overflow.length === 0) {
    return { text: kept.join("\n"), linesShown: kept.length, overflowCount: 0, digested: false };
  }

  const digest = await digestFeedOverflow(overflow, opts.judge);
  const combined = kept.length ? `${kept.join("\n")}\n${digest}` : digest;
  const text = combined.length > maxChars ? `${combined.slice(0, maxChars - 1)}…` : combined;
  return {
    text,
    linesShown: text.split("\n").length,
    overflowCount: overflow.length,
    digested: true,
  };
}
