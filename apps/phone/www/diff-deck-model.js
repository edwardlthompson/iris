/** Pure model and markup for the swipeable diff deck (no DOM, so it is unit tested). */
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Fraction of the card width a horizontal drag must cover before it counts as a decision. */
export const SWIPE_FRACTION = 0.3;

/** Turn a finished drag into "keep", "revert" or null (too short, or mostly vertical = scrolling). */
export function swipeDecision(dx, dy, width) {
  const w = Number(width) > 0 ? Number(width) : 320;
  if (Math.abs(dx) < w * SWIPE_FRACTION) return null;
  if (Math.abs(dy) > Math.abs(dx)) return null;
  return dx > 0 ? "keep" : "revert";
}

/** Hunk ids the user already kept this session; they are skipped when the deck redraws. */
const kept = new Set();

export function pendingHunks(hunks = []) {
  return (Array.isArray(hunks) ? hunks : []).filter((h) => h && h.id && !kept.has(h.id));
}

export function resetKept() {
  kept.clear();
}

export function keepHunk(id) {
  if (id) kept.add(id);
}

function lineClass(l) {
  if (l.startsWith("+")) return "add";
  if (l.startsWith("-")) return "del";
  return "ctx";
}

export function hunkCardHtml(h, position, total) {
  const lines = (h.lines || [])
    .map((l) => `<div class="dkLine ${lineClass(l)}">${esc(l) || "&nbsp;"}</div>`)
    .join("");
  const more = h.truncated ? `<div class="dkLine ctx">… more lines not shown</div>` : "";
  return (
    `<div class="dkCard" data-card>` +
    `<div class="dkHead"><b>${esc(h.path)}</b> <small>+${Number(h.added) || 0}/-${Number(h.removed) || 0} · ${position}/${total}</small></div>` +
    `<div class="dkCode">${lines}${more}</div>` +
    `</div>` +
    `<div class="dkActions">` +
    `<button type="button" class="opt dkBtn danger" data-revert>Revert</button>` +
    `<button type="button" class="opt dkBtn" data-comment>Ask agent</button>` +
    `<button type="button" class="opt dkBtn primary" data-keep>Keep</button>` +
    `</div><p class="hint">Swipe right to keep, left to revert, or tap Ask agent to refine this hunk.</p>`
  );
}

export function deckHtml(hunks) {
  const list = pendingHunks(hunks);
  if (!list.length) return `<h3>Diff deck</h3><p class="hint">All changes reviewed.</p>${closeButtonHtml()}`;
  return `<h3>Diff deck</h3>${hunkCardHtml(list[0], 1, list.length)}${closeButtonHtml()}`;
}
