/**
 * Primary-bot proactive routine suggestion cards UI (B-043, #121).
 */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function renderRoutineSuggestionCardsHtml(suggestions = []) {
  if (!Array.isArray(suggestions) || suggestions.length === 0) return "";
  const cards = suggestions
    .map(
      (s, i) =>
        `<div class="botSuggestCard" data-sug-idx="${i}" style="border:1px solid var(--accent,#38bdf8);border-radius:8px;padding:8px 10px;margin:6px 0">` +
        `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">` +
        `<span><b>💡 Routine suggestion:</b> ${esc(s.title)} <small class="hint">(${esc(s.cron)})</small></span>` +
        `<span style="display:flex;gap:6px">` +
        `<button type="button" class="smBtn" data-sug-add="${i}">+ Add Routine</button>` +
        `<button type="button" class="smBtn" data-sug-dismiss="${i}">Dismiss</button>` +
        `</span></div>` +
        `<div class="hint" style="margin-top:4px">${esc(s.prompt)}</div></div>`,
    )
    .join("");
  return `<div class="botSuggestWrap" aria-label="Routine suggestions">${cards}</div>`;
}
