/**
 * Append-only activity feed log (`~/.iris/feed/<yyyy-mm>.jsonl`, S87-10).
 * Deduplicates identical hashes within 10 minutes; producers never block or throw on write failure.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export const FEED_SUMMARY_MAX = 180;
export const FEED_DEDUP_WINDOW_MS = 10 * 60_000;

export const FeedInterruptEnum = z.enum(["silent", "badge", "notify", "urgent"]);
export const FeedActorKindEnum = z.enum(["web", "bot", "owner", "system"]);

export const FeedEventSchema = z.object({
  v: z.literal(1).default(1),
  seq: z.number().int().nonnegative(),
  ts: z.number().int().nonnegative(),
  kind: z.string().min(1).max(64),
  actor: z.string().min(1).max(80),
  actorKind: FeedActorKindEnum.default("system"),
  repo: z.string().max(160).nullable().default(null),
  refs: z.array(z.string().max(120)).default([]),
  interrupt: FeedInterruptEnum.default("badge"),
  summary: z.string().min(1).max(FEED_SUMMARY_MAX),
  payload: z.record(z.string(), z.unknown()).default({}),
  hash: z.string().min(1).max(128),
});

export type FeedEvent = z.infer<typeof FeedEventSchema>;
export type FeedEventInput = Omit<z.input<typeof FeedEventSchema>, "v" | "seq" | "hash" | "ts"> & {
  ts?: number | undefined;
  hash?: string | undefined;
  seq?: number | undefined;
};

let nextSeq = 1;
const recentHashes = new Map<string, number>();

export function resetFeedMemoryState(): void {
  nextSeq = 1;
  recentHashes.clear();
}

export function feedDir(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "feed");
}

export function feedMonthFile(ts = Date.now(), dir = feedDir()): string {
  const d = new Date(ts);
  const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return join(dir, `${ym}.jsonl`);
}

export function computeFeedHash(
  ev: Pick<FeedEventInput, "kind" | "actor" | "repo" | "summary">,
): string {
  return createHash("sha256")
    .update(`${ev.kind}\u0000${ev.actor}\u0000${ev.repo ?? ""}\u0000${ev.summary}`)
    .digest("hex")
    .slice(0, 24);
}

/** Validate, dedup (10-min hash window), and append one feed event; throws on schema violation. */
export function appendFeedEvent(
  input: FeedEventInput,
  opts: {
    dir?: string | undefined;
    writeLine?: ((file: string, line: string) => void) | undefined;
  } = {},
): FeedEvent | null {
  const ts = input.ts ?? Date.now();
  const hash = input.hash ?? computeFeedHash(input);
  const event = FeedEventSchema.parse({
    v: 1,
    seq: input.seq ?? nextSeq++,
    ts,
    kind: input.kind,
    actor: input.actor,
    actorKind: input.actorKind ?? "system",
    repo: input.repo ?? null,
    refs: input.refs ?? [],
    interrupt: input.interrupt ?? "badge",
    summary: input.summary,
    payload: input.payload ?? {},
    hash,
  });

  // Drop identical hash seen within the 10-minute deduplication window.
  for (const [k, seenAt] of recentHashes) {
    if (ts - seenAt > FEED_DEDUP_WINDOW_MS) recentHashes.delete(k);
  }
  const prevAt = recentHashes.get(event.hash);
  if (prevAt !== undefined && ts - prevAt <= FEED_DEDUP_WINDOW_MS && ts >= prevAt) {
    return null;
  }

  const file = feedMonthFile(ts, opts.dir);
  const line = `${JSON.stringify(event)}\n`;
  if (opts.writeLine) {
    opts.writeLine(file, line);
  } else {
    mkdirSync(opts.dir ?? feedDir(), { recursive: true });
    appendFileSync(file, line, "utf8");
  }
  recentHashes.set(event.hash, ts);
  return event;
}

/** Non-throwing producer adapter: validates, logs write failures, and drops cleanly. */
export function emitFeedEvent(
  input: FeedEventInput,
  opts: {
    dir?: string | undefined;
    writeLine?: ((file: string, line: string) => void) | undefined;
    onError?: ((err: unknown) => void) | undefined;
  } = {},
): FeedEvent | null {
  try {
    return appendFeedEvent(input, opts);
  } catch (err) {
    if (opts.onError) opts.onError(err);
    else console.warn("[feed] dropped event:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** Read all valid feed events across monthly JSONL files in ascending timestamp/seq order. */
export function readFeedEvents(dir = feedDir()): FeedEvent[] {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f))
    .sort();
  const out: FeedEvent[] = [];
  for (const file of files) {
    const raw = readFileSync(join(dir, file), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        out.push(FeedEventSchema.parse(JSON.parse(trimmed)));
      } catch {
        /* skip malformed line without losing other events */
      }
    }
  }
  return out.sort((a, b) => a.ts - b.ts || a.seq - b.seq);
}
