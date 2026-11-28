/** Live feed: turn successive diffs of the active file into an ordered stream of edit blocks. Pure. */

export type FeedLine = { k: "+" | "-"; n: number | null; s: string };

export type FeedEvent = {
  id: number;
  at: number;
  file: string;
  add: number;
  del: number;
  lines: FeedLine[];
  /** Lines beyond the cap that were not sent. */
  more: number;
};

export type FeedState = {
  events: FeedEvent[];
  nextId: number;
  lastFile: string;
  lastLines: FeedLine[];
};

export const FEED_KEEP = 400;
export const FEED_LINES_PER_EVENT = 120;
/** A fresh phone asks with since=0 and gets this many newest events. */
export const FEED_INITIAL = 60;

export function newFeedState(): FeedState {
  return { events: [], nextId: 1, lastFile: "", lastLines: [] };
}

/** +/- lines of a unified diff with the line number each one sits at. */
export function diffChangeLines(diffText: string): FeedLine[] {
  const out: FeedLine[] = [];
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;
  for (const raw of diffText.split("\n")) {
    const hh = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(raw);
    if (hh) {
      oldNo = Number(hh[1]);
      newNo = Number(hh[2]);
      inHunk = true;
      continue;
    }
    if (raw.startsWith("diff ") || raw.startsWith("index ")) {
      inHunk = false;
      continue;
    }
    if (!inHunk) continue;
    if (raw.startsWith("+")) {
      out.push({ k: "+", n: newNo, s: raw.slice(1) });
      newNo += 1;
    } else if (raw.startsWith("-")) {
      out.push({ k: "-", n: oldNo, s: raw.slice(1) });
      oldNo += 1;
    } else if (raw.startsWith(" ")) {
      oldNo += 1;
      newNo += 1;
    }
  }
  return out;
}

/** Lines in `next` that were not already in `prev` (multiset difference, order kept). */
export function newChangeLines(prev: FeedLine[], next: FeedLine[]): FeedLine[] {
  const counts = new Map<string, number>();
  for (const l of prev) {
    const key = `${l.k}${l.s}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const fresh: FeedLine[] = [];
  for (const l of next) {
    const key = `${l.k}${l.s}`;
    const c = counts.get(key) ?? 0;
    if (c > 0) counts.set(key, c - 1);
    else fresh.push(l);
  }
  return fresh;
}

/** Record the current diff of `file`. Returns the new event, or null when nothing changed. */
export function recordDiff(
  state: FeedState,
  file: string,
  diffText: string,
  at: number,
): FeedEvent | null {
  const lines = diffChangeLines(diffText);
  const sameFile = file === state.lastFile;
  const fresh = sameFile ? newChangeLines(state.lastLines, lines) : lines;
  state.lastFile = file;
  state.lastLines = lines;
  if (!fresh.length) return null;
  const shown = fresh.slice(0, FEED_LINES_PER_EVENT);
  const event: FeedEvent = {
    id: state.nextId,
    at,
    file,
    add: fresh.filter((l) => l.k === "+").length,
    del: fresh.filter((l) => l.k === "-").length,
    lines: shown,
    more: fresh.length - shown.length,
  };
  state.nextId += 1;
  state.events.push(event);
  if (state.events.length > FEED_KEEP) state.events.splice(0, state.events.length - FEED_KEEP);
  return event;
}

/** Events newer than `since`, oldest first, capped so one poll stays small. */
export function eventsSince(state: FeedState, since: number): FeedEvent[] {
  const fresh = since > 0 ? state.events.filter((e) => e.id > since) : state.events;
  return fresh.slice(-FEED_INITIAL);
}
