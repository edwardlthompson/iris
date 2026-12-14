/** The By model and By effort tables under the Spend & Usage leaderboard. Pure: the caller passes its own formatters. */
const SECTIONS = [
  { key: "byModel", title: "By model", head: "Model", empty: "No model turns in this window." },
  { key: "byEffort", title: "By effort", head: "Effort", empty: "No effort levels in this window." },
];

function tableHtml(rows, head, { esc, fmtUsd, fmtInt }) {
  const body = rows
    .map(
      (r) =>
        `<tr><td>${esc(r.label || "")}</td><td class="num">${esc(fmtInt(r.turns))}</td>` +
        `<td class="num">${esc(fmtInt(r.tokens))}</td><td class="num">${esc(fmtUsd(r.costUsd))}</td></tr>`,
    )
    .join("");
  const cols = [head, "Turns", "Tokens", "Cost"]
    .map((h, i) => `<th${i ? ' class="num"' : ""}>${esc(h)}</th>`)
    .join("");
  return `<div class="mdTable costLbTable"><table><thead><tr>${cols}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** Both breakdowns for one window summary, each under its own heading. A missing summary draws nothing. */
export function breakdownHtml(win, deps) {
  if (!win) return "";
  return SECTIONS.map(({ key, title, head, empty }) => {
    const rows = Array.isArray(win[key]) ? win[key] : [];
    const body = rows.length ? tableHtml(rows, head, deps) : `<div class="costLbSub">${deps.esc(empty)}</div>`;
    return `<div class="uxSectionHead">${deps.esc(title)}</div>${body}`;
  }).join("");
}
