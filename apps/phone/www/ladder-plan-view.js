// Routing ladder settings page (opened from Settings → "Routing ladder"). Draws ladderPlanView() as a sheet.
import { openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { ladderPlanView } from "./ladder-plan-model.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

function listHtml(rows) {
  if (!rows.length) return `<p class="hint">Nothing funded for this section right now.</p>`;
  return `<ol class="lpList">${rows
    .map(
      (r, i) =>
        `<li class="lpRow${i === 0 ? " lpFirst" : ""}"><span class="lpName">${esc(r.label)}</span>` +
        `<span class="lpMeta">${esc(r.leg)} · ${esc(r.score)}${i === 0 ? " · tried first" : ""}</span></li>`,
    )
    .join("")}</ol>`;
}

/** The page's HTML: one block per performance tier, then one collapsible block per complication type. */
export function ladderPlanHtml(plan) {
  // Before the host's first status, the page says so. "Nothing funded" would claim the host has no models.
  if (!plan) {
    return (
      `<h3>Routing ladder</h3>` +
      `<p class="hint">Loading the routing ladder from your Iris host.</p>` +
      `${closeButtonHtml()}`
    );
  }
  const view = ladderPlanView(plan);
  const note = view.aaAvailable
    ? "Each list is ordered by Artificial Analysis score. Only models with quota left are shown."
    : "Artificial Analysis scores are not loaded yet, so these lists fall back to leg order. Only models with quota left are shown.";
  const tiers = view.tiers
    .map((t) => `<section class="lpTier"><h4>${esc(t.title)}</h4>${listHtml(t.rows)}</section>`)
    .join("");
  const complications = view.complications
    .map(
      (c) =>
        `<details class="lpComp"><summary>${esc(c.title)} (${c.rows.length})</summary>${listHtml(c.rows)}</details>`,
    )
    .join("");
  const images = (view.imageLadders || [])
    .map((t) => `<section class="lpTier"><h4>${esc(t.title)}</h4>${listHtml(t.rows)}</section>`)
    .join("");
  return (
    `<h3>Routing ladder</h3>` +
    `<p class="hint">${esc(note)}</p>` +
    `<h4>By performance tier</h4>${tiers}` +
    `<h4>Image generator ladders</h4>${images}` +
    `<h4>By complication type</h4>${complications}` +
    `${closeButtonHtml()}`
  );
}

/** Opens the routing ladder page over the current sheet. */
export function openLadderPlanSheet(plan) {
  openSheet(ladderPlanHtml(plan));
}

/**
 * Repaints the routing ladder page in place when a status brings a plan. Only an open page is repainted: a closed one
 * keeps its heading in the DOM, so checking the heading alone would reopen it full-screen on the next status.
 */
export function repaintLadderPlanSheet(plan) {
  const sheet = document.getElementById("sheet");
  if (!sheet?.classList.contains("open")) return;
  if (sheet.querySelector("h3")?.textContent !== "Routing ladder") return;
  const scroll = sheet.scrollTop;
  openSheet(ladderPlanHtml(plan));
  sheet.scrollTop = scroll;
}
