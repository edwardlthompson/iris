/**
 * Clean-room OpenBot parity: mid-turn steering queue, check-in offers, and pause state.
 * Adapted from CopilotKit/OpenBot (MIT, b267acafb2f9aed9a8c8182c3fdb774f6b28ad63).
 */
export const MID_TURN_MESSAGE_PREFIX = "mid-turn-";
export const OFFER_CHECK_IN_TOOL = "offer_check_in";
const MAX_QUEUED_PER_BOT = 12;

export type MidTurnMessage = {
  id: string;
  text: string;
  at: number;
};

export type CheckInOffer = {
  subject: string;
  focus?: string | undefined;
  link?: string | undefined;
};

export type PausedLookState = {
  paused: boolean;
  reason?: string | undefined;
  since?: number | undefined;
};

const OPEN = "<system-reminder>\nThe user sent a new message while you were working:\n";
const CLOSE = "\n\nAddress the message above as you continue this turn.\n</system-reminder>";

export function midTurnMessageId(id: string): string {
  return `${MID_TURN_MESSAGE_PREFIX}${id}`;
}

export function isMidTurnMessage(message: { id?: unknown }): boolean {
  return typeof message.id === "string" && message.id.startsWith(MID_TURN_MESSAGE_PREFIX);
}

export function midTurnIdOf(messageId: string): string | undefined {
  return messageId.startsWith(MID_TURN_MESSAGE_PREFIX)
    ? messageId.slice(MID_TURN_MESSAGE_PREFIX.length)
    : undefined;
}

/** Wrap a mid-turn user message for the model without mutating what the UI displays. */
export function midTurnNote(words: string): string {
  return `${OPEN}${words}${CLOSE}`;
}

/** Recover the owner's raw wording from a wrapped mid-turn note. */
export function midTurnWords(text: string): string {
  return text.startsWith(OPEN) && text.endsWith(CLOSE)
    ? text.slice(OPEN.length, text.length - CLOSE.length)
    : text;
}

const queues = new Map<string, MidTurnMessage[]>();
const pausedLooks = new Map<string, PausedLookState>();

/** Queue a follow-up steering note for a running bot turn (FIFO, bounded). */
export function enqueueMidTurnMessage(
  botId: string,
  text: string,
  id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  now = Date.now(),
): MidTurnMessage | null {
  const clean = text.trim().slice(0, 4000);
  if (!botId.trim() || !clean) return null;
  const msg: MidTurnMessage = { id: midTurnMessageId(id), text: clean, at: now };
  const list = queues.get(botId) ?? [];
  list.push(msg);
  if (list.length > MAX_QUEUED_PER_BOT) list.splice(0, list.length - MAX_QUEUED_PER_BOT);
  queues.set(botId, list);
  return msg;
}

/** Drain all pending steering messages for `botId`, returning them oldest-first. */
export function drainMidTurnMessages(botId: string): MidTurnMessage[] {
  const list = queues.get(botId);
  if (!list || list.length === 0) return [];
  queues.delete(botId);
  return [...list];
}

export function pendingMidTurnCount(botId: string): number {
  return queues.get(botId)?.length ?? 0;
}

export function clearMidTurnQueue(botId: string): void {
  queues.delete(botId);
}

/** Format drained mid-turn steering notes as model reminder blocks. */
export function formatMidTurnSteerBlock(messages: readonly MidTurnMessage[]): string {
  if (!messages.length) return "";
  return messages.map((m) => midTurnNote(m.text)).join("\n\n");
}

/** Validate a bot's `offer_check_in` tool payload. */
export function validateCheckInOffer(raw: unknown): CheckInOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const subject = typeof obj.subject === "string" ? obj.subject.trim().slice(0, 120) : "";
  if (!subject) return null;
  const focus =
    typeof obj.focus === "string" && obj.focus.trim() ? obj.focus.trim().slice(0, 240) : undefined;
  let link: string | undefined;
  if (typeof obj.link === "string" && obj.link.trim()) {
    const candidate = obj.link.trim();
    if (/^https?:\/\//i.test(candidate)) link = candidate.slice(0, 400);
  }
  return {
    subject,
    ...(focus ? { focus } : {}),
    ...(link ? { link } : {}),
  };
}

export function setBotLookPaused(
  botId: string,
  paused: boolean,
  reason?: string,
  now = Date.now(),
): PausedLookState {
  const state: PausedLookState = paused
    ? { paused: true, reason: reason?.trim().slice(0, 200) || "Paused by owner", since: now }
    : { paused: false };
  pausedLooks.set(botId, state);
  return state;
}

export function getBotLookPaused(botId: string): PausedLookState {
  return pausedLooks.get(botId) ?? { paused: false };
}
