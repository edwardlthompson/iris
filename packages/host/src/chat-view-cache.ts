/**
 * Short-lived cache for chat views. The phone, the tablet and the desktop app poll chat, changes and live edits every
 * 2s. Building a view runs synchronously on the host's main thread, and a cold unified view took 3.4 s on this PC.
 * A view is therefore kept for at least CHAT_VIEW_BUILD_MULTIPLE times as long as it took to build, so a slow build
 * is not repeated on every poll. A reply then waits at most one build, which keeps pairing inside the phone's 8 s
 * window. An Iris turn clears the cache at once (invalidateChatView), so the longer window only delays changes made
 * outside Iris.
 */
export const CHAT_VIEW_TTL_MS = 15_000;
export const CHAT_VIEW_BUILD_MULTIPLE = 4;

type Entry<T> = { at: number; ttlMs: number; value: T };
const entries = new Map<string, Entry<unknown>>();

export function cachedChatView<T>(key: string, compute: () => T, now = Date.now()): T {
  const hit = entries.get(key) as Entry<T> | undefined;
  if (hit && now - hit.at < hit.ttlMs) return hit.value;
  const started = Date.now();
  const value = compute();
  const builtMs = Math.max(0, Date.now() - started);
  const ttlMs = Math.max(CHAT_VIEW_TTL_MS, CHAT_VIEW_BUILD_MULTIPLE * builtMs);
  entries.set(key, { at: now, ttlMs, value });
  return value;
}

/** Call after Iris writes a turn, so the next view includes it. */
export function invalidateChatView(): void {
  entries.clear();
}
