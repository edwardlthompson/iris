/** Draws the -----New----- line above the first chat item the person has not seen. Pure rules are in chat-unseen.js. */
import { condenseTurns } from "./chat-ui.js";
import { NEW_LINE_TEXT } from "./chat-unseen.js";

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
  const line = document.createElement("div");
  line.className = "chatNewLine";
  line.setAttribute("role", "separator");
  line.setAttribute("aria-label", "New messages");
  const pill = document.createElement("span");
  pill.textContent = NEW_LINE_TEXT;
  line.append(pill);
  row.before(line);
}
