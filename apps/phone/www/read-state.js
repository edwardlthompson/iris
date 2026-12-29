/**
 * Cross-device read state cache (Row #112): stores `lastReadAt` per thread key (`chat:<id>`, `bot:<id>`,
 * `live:stream`) in localStorage as an offline cache, synced through the PC host with last-write-wins (max ts).
 */

export const READ_STATE_KEY = "iris.readState";
export const LEGACY_BOTS_SEEN_KEY = "iris.botsLastSeen";

export function botReadKey(botId) {
  return `bot:${botId}`;
}

export function chatReadKey(chatId) {
  return `chat:${chatId || "unified"}`;
}

export const LIVE_READ_KEY = "live:stream";
export const FEED_READ_KEY = "feed:all";
export const FILES_READ_KEY = "files:all";
export const MEDIA_READ_KEY = "media:all";
export const AUDIO_READ_KEY = "audio:all";

/** Format a numeric unread count for red tab pills (`""` for 0, `"1"`..`"99"`, `"99+"`). */
export function formatBadgeCount(count) {
  const n = Math.trunc(Number(count) || 0);
  if (n <= 0) return "";
  return n > 99 ? "99+" : String(n);
}

/** Count entries whose numeric timestamp is strictly newer than `lastReadAt`. */
export function countUnreadAfter(timestamps, lastReadAt = 0) {
  const floor = Math.max(0, Math.trunc(Number(lastReadAt) || 0));
  let total = 0;
  for (const ts of timestamps || []) {
    const n = Number(ts);
    if (Number.isFinite(n) && n > floor) total += 1;
  }
  return total;
}

function cleanMap(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!k) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) out[k] = Math.trunc(n);
  }
  return out;
}

/** Load the offline read-state cache and migrate any legacy `iris.botsLastSeen` entries into `bot:<id>`. */
export function loadReadState(storage = globalThis.localStorage) {
  let state = {};
  try {
    const raw = storage?.getItem(READ_STATE_KEY);
    if (raw) state = cleanMap(JSON.parse(raw));
  } catch {
    state = {};
  }
  try {
    const legacyRaw = storage?.getItem(LEGACY_BOTS_SEEN_KEY);
    if (legacyRaw) {
      const legacy = cleanMap(JSON.parse(legacyRaw));
      let migrated = false;
      for (const [botId, ts] of Object.entries(legacy)) {
        const key = botReadKey(botId);
        if (ts > (state[key] ?? 0)) {
          state[key] = ts;
          migrated = true;
        }
      }
      if (migrated) saveReadState(state, storage);
      storage?.removeItem(LEGACY_BOTS_SEEN_KEY);
    }
  } catch {
    /* Legacy migration is best-effort. */
  }
  return state;
}

/** Save the read-state map to localStorage (ignores quota/blocked errors). */
export function saveReadState(state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(READ_STATE_KEY, JSON.stringify(cleanMap(state)));
  } catch {
    /* Offline cache failure must not block the UI. */
  }
}

/** Last-write-wins merge: per key, keep the larger timestamp. Returns `local` if nothing changed. */
export function mergeReadStates(local, remote) {
  const a = cleanMap(local);
  const b = cleanMap(remote);
  let changed = false;
  const out = { ...a };
  for (const [k, ts] of Object.entries(b)) {
    if (ts > (out[k] ?? 0)) {
      out[k] = ts;
      changed = true;
    }
  }
  return changed ? out : local;
}

/** Advance one thread key if `ts` is newer than stored. Returns the same object if unchanged. */
export function markThreadRead(state, threadKey, ts = Date.now()) {
  const key = String(threadKey || "").trim();
  const next = Math.trunc(Number(ts));
  if (!key || !Number.isFinite(next) || next < 0) return state;
  if (next <= (state?.[key] ?? 0)) return state;
  return { ...(state || {}), [key]: next };
}

/** Return keys where `local` is ahead of `remote` so offline reads sync up on reconnect. */
export function newerLocalMarks(local, remote) {
  const a = cleanMap(local);
  const b = cleanMap(remote);
  const out = [];
  for (const [threadKey, lastReadAt] of Object.entries(a)) {
    if (lastReadAt > (b[threadKey] ?? 0)) out.push({ threadKey, lastReadAt });
  }
  return out;
}

/** Project `bot:<id>` entries back into a plain `{ [botId]: ts }` view for `bots-usage.js`. */
export function botSeenView(state) {
  const out = {};
  for (const [k, v] of Object.entries(state || {})) {
    if (k.startsWith("bot:") && Number.isFinite(v) && v >= 0) out[k.slice(4)] = v;
  }
  return out;
}
