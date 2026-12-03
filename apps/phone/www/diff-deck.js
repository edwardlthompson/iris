/** Swipeable diff deck: one change (hunk) per card. Swipe right to keep it, left to revert it, or comment. */
import { closeSheet, openSheet } from "./shell.js";
import { deckHtml, keepHunk, pendingHunks, swipeDecision } from "./diff-deck-model.js";

export { resetKept } from "./diff-deck-model.js";

export function showDiffDeck(hunks = [], { onRevert, onComment } = {}) {
  const render = () => {
    openSheet(deckHtml(hunks));
    const sheet = document.getElementById("sheet");
    if (!sheet) return;
    const top = pendingHunks(hunks)[0];
    const decide = (what) => {
      if (!top) return;
      if (what === "keep") {
        keepHunk(top.id);
        render();
      } else if (what === "comment") {
        closeSheet();
        onComment?.(top);
      } else {
        onRevert?.(top.path, top.id);
      }
    };
    sheet.onclick = (ev) => {
      const t = ev.target.closest("[data-keep],[data-revert],[data-comment],[data-close]");
      if (!t) return;
      if (t.hasAttribute("data-close")) return closeSheet();
      if (t.hasAttribute("data-comment")) return decide("comment");
      decide(t.hasAttribute("data-keep") ? "keep" : "revert");
    };
    const card = sheet.querySelector("[data-card]");
    if (!card) return;
    let sx = 0;
    let sy = 0;
    card.addEventListener("touchstart", (e) => {
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    card.addEventListener("touchend", (e) => {
      const t = e.changedTouches[0];
      const d = swipeDecision(t.clientX - sx, t.clientY - sy, card.offsetWidth);
      if (d) decide(d);
    }, { passive: true });
  };
  render();
}
