/**
 * Short-lived cache for chat views. The phone polls chat, changes and live edits every 2s, and
 * each poll used to re-read every IDE transcript. One read now serves all three within the TTL.
 * An Iris turn clears the cache at once (invalidateChatView), so the TTL only delays changes made outside Iris.
 */
export const CHAT_VIEW_TTL_MS = 4000;

type Entry<T> = { at: number; value: T };
const entries = new Map<string, Entry<unknown>>();

export function cachedChatView<T>(key: string, compute: () => T, now = Date.now()): T {
  const hit = entries.get(key) as Entry<T> | undefined;
  if (hit && now - hit.at < CHAT_VIEW_TTL_MS) return hit.value;
  const value = compute();
  entries.set(key, { at: now, value });
  return value;
}

/** Call after Iris writes a turn, so the next view includes it. */
export function invalidateChatView(): void {
  entries.clear();
}
