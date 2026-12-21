/**
 * Offline read-only cache for recent Code chats and Bot threads (D-010).
 * Uses localStorage with a bounded LRU footprint so PWA works offline without extra deps.
 */
const PREFIX = "iris.offline.thread.v1:";
const INDEX_KEY = "iris.offline.thread.index.v1";
const MAX_THREADS = 25;
const MAX_ENTRIES_PER_THREAD = 120;

function readIndex(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = JSON.parse(storage.getItem(INDEX_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function cacheThreadSnapshot(id, title, entries, storage = globalThis.localStorage) {
  if (!storage || !id) return false;
  try {
    const key = String(id).slice(0, 80);
    const trimmed = Array.isArray(entries) ? entries.slice(-MAX_ENTRIES_PER_THREAD) : [];
    const payload = {
      id: key,
      title: String(title || key).slice(0, 80),
      savedAt: Date.now(),
      entries: trimmed,
    };
    storage.setItem(PREFIX + key, JSON.stringify(payload));
    const idx = readIndex(storage).filter((x) => x.id !== key);
    idx.unshift({ id: key, title: payload.title, savedAt: payload.savedAt, count: trimmed.length });
    const drop = idx.splice(MAX_THREADS);
    for (const old of drop) storage.removeItem(PREFIX + old.id);
    storage.setItem(INDEX_KEY, JSON.stringify(idx));
    return true;
  } catch {
    return false;
  }
}

export function readCachedThread(id, storage = globalThis.localStorage) {
  if (!storage || !id) return null;
  try {
    const raw = storage.getItem(PREFIX + String(id).slice(0, 80));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function listCachedThreads(storage = globalThis.localStorage) {
  return readIndex(storage);
}

export function clearOfflineCache(storage = globalThis.localStorage) {
  if (!storage) return;
  for (const item of readIndex(storage)) storage.removeItem(PREFIX + item.id);
  storage.removeItem(INDEX_KEY);
}
