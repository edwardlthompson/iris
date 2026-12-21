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
export type ExternalEventKind = "git" | "email" | "webhook";
export interface ExternalRoutineEvent {
  kind: ExternalEventKind;
  detail: string;
  at: number;
}

const pendingEvents: ExternalRoutineEvent[] = [];

export function pushRoutineEvent(kind: ExternalEventKind, detail: string): void {
  pendingEvents.push({ kind, detail: detail.slice(0, 2000), at: Date.now() });
  if (pendingEvents.length > 200) pendingEvents.splice(0, pendingEvents.length - 200);
}

export function drainRoutineEvents(kind?: ExternalEventKind): ExternalRoutineEvent[] {
  if (!kind) return pendingEvents.splice(0);
  const matched: ExternalRoutineEvent[] = [];
  for (let i = pendingEvents.length - 1; i >= 0; i -= 1) {
    if (pendingEvents[i]!.kind === kind) matched.unshift(...pendingEvents.splice(i, 1));
  }
  return matched;
}
