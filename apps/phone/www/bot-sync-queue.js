/**
 * Offline bot-message queue, folder/@mention badges & cross-device draft storage (B-041, #120).
 */
export const BOT_QUEUE_KEY = "iris.botOfflineQueue.v1";
export const BOT_DRAFTS_KEY = "iris.botDrafts.v1";

function safeRead(storage, key, fallback) {
  try {
    const raw = storage?.getItem?.(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(storage, key, val) {
  try {
    storage?.setItem?.(key, JSON.stringify(val));
  } catch {
    /* ignore storage quota errors */
  }
}

export function enqueueOfflineBotMessage(storage, { botId, text, model = "" }) {
  const clean = String(text || "").trim();
  if (!botId || !clean) return [];
  const q = safeRead(storage, BOT_QUEUE_KEY, []);
  const entry = {
    id: `bq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    botId,
    text: clean,
    model,
    ts: Date.now(),
  };
  q.push(entry);
  const next = q.slice(-50);
  safeWrite(storage, BOT_QUEUE_KEY, next);
  return next;
}

export function loadOfflineBotQueue(storage) {
  const q = safeRead(storage, BOT_QUEUE_KEY, []);
  return Array.isArray(q) ? q : [];
}

export function drainOfflineBotQueue(storage, sendFn) {
  const q = loadOfflineBotQueue(storage);
  if (q.length === 0) return 0;
  let sent = 0;
  const remaining = [];
  for (const item of q) {
    try {
      if (sendFn(item) !== false) sent += 1;
      else remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  safeWrite(storage, BOT_QUEUE_KEY, remaining);
  return sent;
}

export function computeFolderUnreadBadges(bots = [], hasUnreadFn = () => false) {
  const counts = {};
  for (const b of bots) {
    const folder = (b.folder || "General").trim() || "General";
    if (hasUnreadFn(b)) counts[folder] = (counts[folder] || 0) + 1;
  }
  return counts;
}

export function extractMentionInbox(messages = [], botNames = []) {
  const lowered = new Set(botNames.map((n) => `@${String(n).toLowerCase()}`));
  const hits = [];
  for (const m of messages) {
    const txt = String(m?.text || "");
    if (!txt.includes("@")) continue;
    const found = txt.match(/@[A-Za-z0-9_-]+/g) || [];
    if (lowered.size === 0 || found.some((tag) => lowered.has(tag.toLowerCase()))) {
      hits.push({ ...m, mentions: found });
    }
  }
  return hits;
}

export function saveBotDraft(storage, botId, text) {
  if (!botId) return {};
  const drafts = safeRead(storage, BOT_DRAFTS_KEY, {});
  const clean = String(text || "");
  if (clean) drafts[botId] = clean;
  else delete drafts[botId];
  safeWrite(storage, BOT_DRAFTS_KEY, drafts);
  return drafts;
}

export function loadBotDraft(storage, botId) {
  const drafts = safeRead(storage, BOT_DRAFTS_KEY, {});
  return typeof drafts?.[botId] === "string" ? drafts[botId] : "";
}
