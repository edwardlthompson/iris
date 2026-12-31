/**
 * The sort row above the usage sheet's program cards. A–Z and Leaderboard keep their words. The remaining share (up and
 * down) and the ladder order are icons, so the row fits a phone screen instead of spilling sideways.
 */

const LADDER_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 3v18M16 3v18M8 7h8M8 11h8M8 15h8M8 19h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

const SORT_BUTTONS = [
  { mode: "name", glyph: "A–Z", label: "A–Z, alphabetical" },
  { mode: "left-asc", glyph: "↑", label: "↑ Remaining, lowest first" },
  { mode: "left-desc", glyph: "↓", label: "↓ Remaining, highest first" },
  { mode: "source-order", glyph: LADDER_ICON, label: "Ladder order" },
];

/** The usage sheet's sort row, with the order in `mode` marked on and the leaderboard button last. */
export function usageSortRowHtml(mode) {
  const buttons = SORT_BUTTONS.map(({ mode: id, glyph, label }) => {
    const on = id === mode;
    const icon = glyph === "A–Z" ? "" : " sortIcon";
    return `<button type="button" class="sortBtn${on ? " on" : ""}${icon}" data-program-sort="${id}" aria-pressed="${on}" aria-label="${label}" title="${label}">${glyph}</button>`;
  });
  buttons.push('<button type="button" class="sortBtn" data-usage-leaderboard>Leaderboard</button>');
  return `<div class="sortRow usageSortRow" role="group" aria-label="Sort programs">${buttons.join("")}</div>`;
}
