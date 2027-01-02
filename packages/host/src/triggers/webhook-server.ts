import { createHmac, timingSafeEqual } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "../atomic-store.js";

/** Verify an inbound webhook trigger using HMAC-SHA256 (`x-iris-signature`) or Bearer token (C-002). */
export function verifyWebhookAuth(opts: {
  secret?: string | undefined;
  rawBody: string;
  signatureHeader?: string | undefined;
  authHeader?: string | undefined;
}): boolean {
  const secret = String(opts.secret || "").trim();
  if (!secret) return true;
  if (opts.signatureHeader) {
    const provided = opts.signatureHeader.replace(/^sha256=/i, "").trim();
    const expected = createHmac("sha256", secret).update(opts.rawBody).digest("hex");
    const a = Buffer.from(provided, "utf8");
    const b = Buffer.from(expected, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  }
  if (opts.authHeader) {
    const tok = opts.authHeader.replace(/^Bearer\s+/i, "").trim();
    const a = Buffer.from(tok, "utf8");
    const b = Buffer.from(secret, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  }
  return false;
}

export interface DeadLetterItem {
  id: string;
  kind: "schedule" | "routine";
  targetId: string;
  name: string;
  reason: string;
  payload: string;
  at: number;
}

function dlqFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "automation-dlq.json");
}

export function listDeadLetters(): DeadLetterItem[] {
  return safeReadJson<DeadLetterItem[]>(dlqFile(), []);
}

export function recordDeadLetter(item: Omit<DeadLetterItem, "id" | "at">): DeadLetterItem {
  const list = listDeadLetters();
  const entry: DeadLetterItem = {
    ...item,
    id: `dlq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    at: Date.now(),
  };
  list.unshift(entry);
  atomicWriteJson(dlqFile(), list.slice(0, 100));
  return entry;
}

export function popDeadLetter(id: string): DeadLetterItem | null {
  const list = listDeadLetters();
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return null;
  const [removed] = list.splice(idx, 1);
  atomicWriteJson(dlqFile(), list);
  return removed ?? null;
}

/** Pending event queue for git / email / slack / linear / webhook triggers (C-005). */
/** "tracker" is an issue or chat source (Jira, Linear, Slack); its events carry the source in `tag` (GAP-05). */
export type ExternalEventKind = "git" | "email" | "webhook" | "tracker";
export interface ExternalRoutineEvent {
  kind: ExternalEventKind;
  detail: string;
  at: number;
  /** Set by a producer: the resolved repo folder a git event came from, or the source of a tracker event. */
  tag?: string | undefined;
  /** Set by a producer: the git event name, so a push never matches a commit routine. */
  event?: string | undefined;
  /** The routines that have already taken this event. Each routine takes an event once. */
  takenBy: string[];
}

/** Events older than this leave the queue, so a routine enabled later does not act on old news. */
const EVENT_TTL_MS = 60 * 60_000;
const QUEUE_CAP = 200;

const pendingEvents: ExternalRoutineEvent[] = [];

export type RoutineEventExtra = { tag?: string | undefined; event?: string | undefined };

export function pushRoutineEvent(
  kind: ExternalEventKind,
  detail: string,
  extra: RoutineEventExtra = {},
): void {
  const now = Date.now();
  pendingEvents.push({
    kind,
    detail: detail.slice(0, 2000),
    at: now,
    tag: extra.tag,
    event: extra.event,
    takenBy: [],
  });
  while (pendingEvents.length && now - pendingEvents[0]!.at > EVENT_TTL_MS) pendingEvents.shift();
  if (pendingEvents.length > QUEUE_CAP) pendingEvents.splice(0, pendingEvents.length - QUEUE_CAP);
}

/**
 * The events of one kind that this routine has not taken yet and that `match` accepts. Taking an event does not remove
 * it, so each routine that matches sees it once, and a routine that is off when an event arrives still gets it later.
 */
export function takeRoutineEvents(
  kind: ExternalEventKind,
  routineId: string,
  match: (event: ExternalRoutineEvent) => boolean,
): ExternalRoutineEvent[] {
  const taken: ExternalRoutineEvent[] = [];
  for (const event of pendingEvents) {
    if (event.kind !== kind || event.takenBy.includes(routineId) || !match(event)) continue;
    event.takenBy.push(routineId);
    taken.push(event);
  }
  return taken;
}

export function drainRoutineEvents(kind?: ExternalEventKind): ExternalRoutineEvent[] {
  if (!kind) return pendingEvents.splice(0);
  const matched: ExternalRoutineEvent[] = [];
  for (let i = pendingEvents.length - 1; i >= 0; i -= 1) {
    if (pendingEvents[i]!.kind === kind) matched.unshift(...pendingEvents.splice(i, 1));
  }
  return matched;
}
