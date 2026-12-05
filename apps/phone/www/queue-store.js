/**
 * Keeps the phone's send queue across socket drops, app restarts and reconnects.
 * The queue is cleared only by an explicit action (Stop, New chat, Unpair), never by a dropped connection.
 */
export const QUEUE_STORAGE_KEY = "iris.queue";
export const QUEUE_LIMIT = 50;

/** Reads the saved queue as [{ t }] entries. Returns [] for missing, corrupt or non-array data. */
export function loadQueue(storage) {
  if (!storage) return [];
  let raw = null;
  try {
    raw = storage.getItem(QUEUE_STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((q) => q && typeof q.t === "string" && q.t.trim())
    .slice(0, QUEUE_LIMIT)
    .map((q) => ({ t: q.t }));
}

/** Writes the queue as [{ t }] entries. An empty queue removes the saved copy. */
export function saveQueue(storage, queue) {
  if (!storage) return;
  try {
    if (!queue.length) {
      storage.removeItem(QUEUE_STORAGE_KEY);
      return;
    }
    const slim = queue.slice(0, QUEUE_LIMIT).map((q) => ({ t: q.t }));
    storage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // Storage full or unavailable: the in-memory queue still works for this session.
  }
}
