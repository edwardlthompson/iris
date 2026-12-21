import { randomInt } from "node:crypto";

export interface InboundChannelMessage {
  channel: "telegram" | "discord" | "slack" | "whatsapp" | "signal" | "imessage" | "generic";
  senderId: string;
  senderName?: string;
  chatId: string;
  threadId?: string;
  text: string;
  isCommand: boolean;
  command?: string;
}

/** Parse inbound payloads from Telegram, Discord, Slack, or generic webhooks into a unified message shape (B-008). */
export function parseInboundChannelPayload(
  channel: InboundChannelMessage["channel"],
  payload: Record<string, unknown>,
): InboundChannelMessage | null {
  let senderId = "";
  let senderName: string | undefined;
  let chatId = "";
  let threadId: string | undefined;
  let text = "";

  if (channel === "telegram") {
    const msg = (payload.message || payload.edited_message) as Record<string, unknown> | undefined;
    if (!msg) return null;
    const from = msg.from as Record<string, unknown> | undefined;
    const chat = msg.chat as Record<string, unknown> | undefined;
    senderId = String(from?.id ?? "");
    senderName = typeof from?.username === "string" ? from.username : undefined;
    chatId = String(chat?.id ?? "");
    threadId =
      typeof msg.message_thread_id === "number" ? String(msg.message_thread_id) : undefined;
    text = String(msg.text || "").trim();
  } else if (channel === "slack") {
    const ev = (payload.event || payload) as Record<string, unknown>;
    if (ev.bot_id) return null;
    senderId = String(ev.user ?? "");
    chatId = String(ev.channel ?? "");
    threadId = typeof ev.thread_ts === "string" ? ev.thread_ts : undefined;
    text = String(ev.text || "").trim();
  } else if (channel === "discord") {
    const author = payload.author as Record<string, unknown> | undefined;
    if (author?.bot) return null;
    senderId = String(author?.id ?? payload.userId ?? "");
    senderName = typeof author?.username === "string" ? author.username : undefined;
    chatId = String(payload.channel_id ?? payload.chatId ?? "");
    text = String(payload.content ?? payload.text ?? "").trim();
  } else if (channel === "whatsapp") {
    const entry = (payload.entry as Array<Record<string, unknown>> | undefined)?.[0];
    const change = (entry?.changes as Array<Record<string, unknown>> | undefined)?.[0];
    const val = (change?.value ?? payload) as Record<string, unknown>;
    const msg = (val.messages as Array<Record<string, unknown>> | undefined)?.[0];
    if (!msg) return null;
    senderId = String(msg.from ?? "");
    chatId = senderId;
    text = String((msg.text as { body?: string } | undefined)?.body ?? "").trim();
  } else if (channel === "signal") {
    const env = (payload.envelope ?? payload) as Record<string, unknown>;
    const dm = (env.dataMessage ?? payload.dataMessage) as Record<string, unknown> | undefined;
    if (!dm) return null;
    senderId = String(env.sourceNumber ?? env.source ?? "");
    senderName = typeof env.sourceName === "string" ? env.sourceName : undefined;
    const grp = dm.groupInfo as { groupId?: string } | undefined;
    chatId = String(grp?.groupId ?? senderId);
    text = String(dm.message ?? "").trim();
  } else if (channel === "imessage") {
    const data = (payload.data ?? payload) as Record<string, unknown>;
    const handle = data.handle as { address?: string } | undefined;
    senderId = String(handle?.address ?? data.sender ?? "");
    chatId = String(data.chatGuid ?? senderId);
    text = String(data.text ?? "").trim();
  } else {
    senderId = String(payload.senderId ?? payload.user ?? "");
    senderName = typeof payload.senderName === "string" ? payload.senderName : undefined;
    chatId = String(payload.chatId ?? payload.channel ?? senderId);
    threadId = typeof payload.threadId === "string" ? payload.threadId : undefined;
    text = String(payload.text ?? payload.message ?? "").trim();
  }

  if (!senderId || !text) return null;
  const cmdMatch = /^\/([a-z0-9_-]{1,24})(?:\s|$)/i.exec(text);
  return {
    channel,
    senderId,
    ...(senderName ? { senderName } : {}),
    chatId,
    ...(threadId ? { threadId } : {}),
    text,
    isCommand: Boolean(cmdMatch),
    ...(cmdMatch?.[1] ? { command: cmdMatch[1].toLowerCase() } : {}),
  };
}

/** Check whether an inbound sender is allowed via explicit allowlist (empty list denies all for safety) (B-008). */
export function isSenderAllowed(senderId: string, allowlist: string[]): boolean {
  const clean = String(senderId || "").trim();
  if (!clean || !Array.isArray(allowlist) || allowlist.length === 0) return false;
  return allowlist.map((s) => String(s).trim()).includes(clean);
}

const pairingCodes = new Map<string, { code: string; expiresAt: number }>();

/** Create a 6-digit single-use DM pairing code valid for 10 minutes (B-008). */
export function issueDmPairingCode(senderId: string, ttlMs = 10 * 60_000): string {
  const code = String(randomInt(100000, 999999));
  pairingCodes.set(String(senderId), { code, expiresAt: Date.now() + ttlMs });
  return code;
}

export function verifyDmPairingCode(senderId: string, code: string, now = Date.now()): boolean {
  const rec = pairingCodes.get(String(senderId));
  if (!rec || rec.expiresAt < now) {
    pairingCodes.delete(String(senderId));
    return false;
  }
  if (rec.code !== String(code || "").trim()) return false;
  pairingCodes.delete(String(senderId));
  return true;
}
