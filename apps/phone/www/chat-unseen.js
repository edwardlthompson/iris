/**
 * Where the -----New----- line goes in a chat. This is the pure part: it keeps a count of the items the person has seen
 * in each chat. It has no DOM, and the caller passes the Storage-like object it saves to.
 */

export const CHAT_SEEN_KEY = "iris.chatSeen";
export const NEW_LINE_TEXT = "-----New-----";

/**
 * The index of the first item not yet seen, or -1 when nothing is new. A chat with no record counts as read, so the
 * first time the phone sees a chat it draws no line.
 */
export function firstUnseenIndex(seenCount, itemCount) {
  if (!Number.isInteger(seenCount) || seenCount < 0) return -1;
  if (!Number.isInteger(itemCount) || itemCount <= seenCount) return -1;
  return seenCount;
}

/** Reads the seen counts. Missing storage, bad JSON or a non-object gives an empty record. */
export function loadChatSeen(storage) {
  try {
    const raw = storage?.getItem(CHAT_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Saves the seen counts. A full or blocked storage keeps the record for this session only. */
export function saveChatSeen(storage, seen) {
  try {
    storage?.setItem(CHAT_SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Storage can be full or blocked. The line still works until the phone restarts.
  }
}

/** The record with `chatKey` marked seen up to `itemCount`. The same object comes back when nothing changed. */
export function markChatSeen(seen, chatKey, itemCount) {
  if (!Number.isInteger(itemCount) || itemCount < 0) return seen;
  if (seen[chatKey] === itemCount) return seen;
  return { ...seen, [chatKey]: itemCount };
}
