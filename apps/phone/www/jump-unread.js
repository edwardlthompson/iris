/** Up-arrow button that jumps to the "New" line, with a count of the items after it (#114). */
import { NEW_LINE_TEXT } from "./chat-unseen.js";

/** Creates the shared Cursor-style New divider element used by code chats, Live view, and bots. */
export function createNewLineEl() {
  const line = document.createElement("div");
  line.className = "chatNewLine";
  line.setAttribute("role", "separator");
  line.setAttribute("aria-label", "New messages");
  const pill = document.createElement("span");
  pill.textContent = NEW_LINE_TEXT;
  line.append(pill);
  return line;
}

/** Items after the New line inside `root`, counted by `itemSelector`. 0 when there is no line. */
export function unreadCount(root, itemSelector = ".msg") {
  const line = root?.querySelector(".chatNewLine");
  if (!line) return 0;
  let n = 0;
  for (let el = line.nextElementSibling; el; el = el.nextElementSibling) {
    if (el.matches(itemSelector)) n += 1;
  }
  return n;
}

/** True when the New line sits outside the visible part of `scroller` (above or below). */
export function lineOffscreen(scroller, line) {
  if (!scroller || !line) return false;
  const box = scroller.getBoundingClientRect();
  const at = line.getBoundingClientRect();
  return at.bottom < box.top || at.top > box.bottom;
}

/** True when the New line is currently visible inside `scroller`. */
export function lineOnscreen(scroller, line) {
  if (!scroller || !line) return false;
  const box = scroller.getBoundingClientRect();
  const at = line.getBoundingClientRect();
  if (box.height === 0 && box.width === 0) return false;
  return at.bottom > box.top && at.top < box.bottom;
}

/**
 * Wires `btn` to `scroller`: shown with a badge while unread items exist and the line is off screen.
 * `opts.mirror` lists other jump buttons (the down arrow) whose badge repeats this one: the same count, shown and hidden at the same moments.
 * Optional `opts.onLineSeen(line)` fires when the New line scrolls into view (so callers can mark read).
 */
export function bindJumpUnread(scroller, btn, itemSelector = ".msg", opts = {}) {
  if (!scroller || !btn || btn.dataset.bound) return () => {};
  btn.dataset.bound = "1";
  const badge = btn.querySelector(".unreadBadge");
  const mirrors = (opts.mirror || []).filter(Boolean);
  // Each mirror keeps the label it was drawn with. While anything is unread, the count is added to that label.
  for (const m of mirrors) {
    if (m.dataset.jumpLabel === undefined) m.dataset.jumpLabel = m.getAttribute("aria-label") || "";
  }
  let lastSeenLine = null;
  const sync = () => {
    const line = scroller.querySelector(".chatNewLine");
    const count = unreadCount(scroller, itemSelector);
    const show = count > 0 && lineOffscreen(scroller, line);
    if (btn.classList.contains("show") !== show) btn.classList.toggle("show", show);
    // The down arrow's badge repeats this one: the same count text, shown and hidden by the same rule.
    const countText = count > 99 ? "99+" : String(count);
    if (badge) {
      if (badge.textContent !== countText) badge.textContent = countText;
      const nextHidden = !show;
      if (badge.hidden !== nextHidden) badge.hidden = nextHidden;
    }
    const nextLabel = count ? `Jump to ${count} unread` : "Jump to first unread";
    if (btn.getAttribute("aria-label") !== nextLabel) btn.setAttribute("aria-label", nextLabel);
    for (const m of mirrors) {
      const mBadge = m.querySelector(".unreadBadge");
      if (mBadge) {
        if (mBadge.textContent !== countText) mBadge.textContent = countText;
        if (mBadge.hidden !== !show) mBadge.hidden = !show;
      }
      const mBase = m.dataset.jumpLabel;
      if (mBase) {
        const mLabel = count ? `${mBase}, ${count} unread` : mBase;
        if (m.getAttribute("aria-label") !== mLabel) m.setAttribute("aria-label", mLabel);
      }
    }
    if (line && count > 0 && line !== lastSeenLine && lineOnscreen(scroller, line)) {
      lastSeenLine = line;
      opts.onLineSeen?.(line);
    }
    if (!line) lastSeenLine = null;
  };
  scroller.addEventListener("scroll", sync, { passive: true });
  const mo =
    typeof MutationObserver === "function"
      ? new MutationObserver((records) => {
          if (records.length && records.every((r) => btn.contains(r.target))) return;
          sync();
        })
      : null;
  mo?.observe(scroller, { childList: true, subtree: true });
  btn.addEventListener("click", () => {
    const line = scroller.querySelector(".chatNewLine");
    if (line) line.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  sync();
  return sync;
}
