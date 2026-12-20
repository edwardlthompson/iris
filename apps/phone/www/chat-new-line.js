/** Draws the -----New----- line above the first chat item the person has not seen. Pure rules are in chat-unseen.js. */
import { condenseTurns } from "./chat-ui.js";
import { createNewLineEl } from "./jump-unread.js";

export { createNewLineEl };

/** True when an item is an assistant turn or live step (not a user message). */
export function isAgentChatItem(it) {
  if (!it || typeof it !== "object") return false;
  if (it.role === "user") return false;
  return true;
}

/** Item timestamp in epoch ms, or 0 when the item carries no usable timestamp. */
export function chatItemTs(it) {
  const n = Number(it?.ts ?? it?.at ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * First assistant turn / live step after `lastReadAt` (#113), or -1 when nothing is unread or no baseline exists.
 */
export function firstUnreadChatIndex(items, lastReadAt) {
  const since = Number(lastReadAt) || 0;
  if (!(since > 0) || !Array.isArray(items) || !items.length) return -1;
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (!isAgentChatItem(it)) continue;
    if (chatItemTs(it) > since) return i;
  }
  return -1;
}

/** Number of assistant turns and live steps after `lastReadAt` (#113). */
export function countUnreadChatItems(items, lastReadAt) {
  const since = Number(lastReadAt) || 0;
  if (!(since > 0) || !Array.isArray(items) || !items.length) return 0;
  let n = 0;
  for (const it of items) {
    if (isAgentChatItem(it) && chatItemTs(it) > since) n += 1;
  }
  return n;
}

/** True when `line` sits visibly inside `scroller`'s viewport. */
export function lineVisibleIn(scroller, line) {
  if (!scroller || !line) return false;
  const box = scroller.getBoundingClientRect();
  const at = line.getBoundingClientRect();
  if (box.height === 0 && box.width === 0) return false;
  return at.bottom > box.top && at.top < box.bottom;
}

/**
 * Puts the line above the row for item `unseenAt` (or the first shown item after it, in the condensed view), and clears
 * any line drawn before. `unseenAt` of -1 draws nothing.
 */
export function markUnseenDivider(itemsEl, items, unseenAt, opts = {}) {
  if (!itemsEl) return;
  itemsEl.querySelectorAll(":scope > .chatNewLine").forEach((el) => el.remove());
  if (!(unseenAt >= 0) || !items?.length) return;
  const shown = opts.condensed && !opts.busy ? condenseTurns(items) : items;
  const at = shown.findIndex((it) => items.indexOf(it) >= unseenAt);
  const row = at >= 0 ? itemsEl.querySelectorAll(":scope > .msg")[at] : null;
  if (!row) return;
  row.before(createNewLineEl());
}
