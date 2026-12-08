/**
 * Tracks per-chat turn counts, token totals, and USD spend in localStorage
 * so overactive or expensive coding chats are easy to spot.
 */
const KEY = "iris.chatUsage";
const DAY_MS = 86_400_000;

export const HIGH_CHAT_TURNS_24H = 30;
export const HIGH_CHAT_COST_24H = 1.0;

function safeStore(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function readAllChatUsage(storage) {
  const s = safeStore(storage);
  if (!s) return {};
  try {
    const raw = JSON.parse(s.getItem(KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function writeAllChatUsage(data, storage) {
  const s = safeStore(storage);
  if (!s) return;
  try {
    s.setItem(KEY, JSON.stringify(data));
  } catch {
    /* ignore quota */
  }
}

/** Records one completed turn for `chatId` ("unified" when unset) and returns its updated usage. */
export function recordChatTurn(chatId, turnUsage, { now = Date.now(), storage } = {}) {
  const id = String(chatId || "unified");
  const all = readAllChatUsage(storage);
  const prev = all[id] || {};
  const recent = Array.isArray(prev.recent) ? prev.recent.filter((r) => now - r.at < DAY_MS) : [];
  const tokens = Number(turnUsage?.totalTokens) || 0;
  const costUsd = Number(turnUsage?.costUsd) || 0;
  recent.push({ at: now, costUsd, tokens });

  const turns = (Number(prev.turns) || 0) + 1;
  const totalTokens = (Number(prev.tokens) || 0) + tokens;
  const totalCostUsd = (Number(prev.costUsd) || 0) + costUsd;
  const next = {
    turns,
    tokens: totalTokens,
    costUsd: totalCostUsd,
    lastAt: now,
    recent,
  };
  all[id] = next;
  writeAllChatUsage(all, storage);
  return summarizeChatRecord(next, now);
}

/** Merges host-persisted per-chat usage into localStorage so turns/tokens survive reloads & upgrades. */
export function hydrateChatUsage(serverMap, { storage } = {}) {
  if (!serverMap || typeof serverMap !== "object") return;
  const all = readAllChatUsage(storage);
  for (const [rawId, entry] of Object.entries(serverMap)) {
    if (!entry || typeof entry !== "object") continue;
    const id = String(rawId || "unified");
    const prev = all[id] || {};
    all[id] = {
      turns: Math.max(Number(prev.turns) || 0, Number(entry.turns) || 0),
      tokens: Math.max(Number(prev.tokens) || 0, Number(entry.tokens) || 0),
      costUsd: Math.max(Number(prev.costUsd) || 0, Number(entry.costUsd) || 0),
      lastAt: Math.max(Number(prev.lastAt) || 0, Number(entry.lastTs) || 0) || null,
      recent: Array.isArray(prev.recent) ? prev.recent : [],
    };
  }
  writeAllChatUsage(all, storage);
}

function summarizeChatRecord(rec, now = Date.now()) {
  if (!rec) return { turns: 0, turns24h: 0, tokens: 0, costUsd: 0, cost24hUsd: 0, lastAt: null };
  const recent = Array.isArray(rec.recent) ? rec.recent.filter((r) => now - r.at < DAY_MS) : [];
  const turns24h = recent.length;
  const cost24hUsd = recent.reduce((sum, r) => sum + (Number(r.costUsd) || 0), 0);
  return {
    turns: Number(rec.turns) || 0,
    turns24h,
    tokens: Number(rec.tokens) || 0,
    costUsd: Number(rec.costUsd) || 0,
    cost24hUsd,
    lastAt: rec.lastAt || null,
  };
}

/** Returns aggregated total + 24h usage for `chatId`. */
export function getChatUsage(chatId, { now = Date.now(), storage } = {}) {
  const id = String(chatId || "unified");
  const all = readAllChatUsage(storage);
  return summarizeChatRecord(all[id], now);
}

/** True when a chat is unusually active or expensive in the last 24h or overall. */
export function isHighChatUsage(u) {
  if (!u) return false;
  return u.turns24h >= HIGH_CHAT_TURNS_24H || u.cost24hUsd >= HIGH_CHAT_COST_24H || u.costUsd >= 3.0;
}

/** Compact label for a chat's usage, e.g. "4 turns · $0.08" or "No usage yet". */
export function formatChatUsage(u) {
  if (!u || !u.turns) return "0 turns";
  const runs = `${u.turns} ${u.turns === 1 ? "turn" : "turns"}`;
  const cost =
    u.costUsd >= 0.01
      ? `$${u.costUsd.toFixed(2)}`
      : u.costUsd > 0
        ? `$${u.costUsd.toFixed(4)}`
        : u.tokens
          ? `${u.tokens.toLocaleString()} tok`
          : "$0.00";
  return `${runs} · ${cost}`;
}
