import { DEFAULT_SORT, sortArrow, sortRows } from "./table-sort.js";

/** The By model and By effort tables under the Spend & Usage leaderboard. Pure: the caller passes its own formatters. */
const SECTIONS = [
  { key: "byModel", title: "By model", head: "Model", empty: "No model turns in this window." },
  { key: "byEffort", title: "By effort", head: "Effort", empty: "No effort levels in this window." },
];

/** How each column of a breakdown table is read, for sorting. */
export const BREAKDOWN_COLUMNS = {
  name: { kind: "text", value: (r) => r.label || "" },
  turns: { kind: "num", value: (r) => Number(r.turns || 0) },
  tokens: { kind: "num", value: (r) => Number(r.tokens || 0) },
  cost: { kind: "num", value: (r) => Number(r.costUsd || 0) },
};

/** A column title that sorts its table. The active column shows its direction, and aria-sort says the same. */
function headCell(table, key, label, sort, esc, num) {
  const active = sort && sort.key === key ? sort : null;
  const aria = active ? (active.dir === "asc" ? "ascending" : "descending") : "none";
  return (
    `<th${num ? ' class="num"' : ""} aria-sort="${aria}"><button type="button" class="costLbSortBtn" ` +
    `data-sort-table="${table}" data-sort="${key}">${esc(label)}${sortArrow(sort, key)}</button></th>`
  );
}

function tableHtml(rows, head, { esc, fmtUsd, fmtInt }, table, sort) {
  const body = sortRows(rows, sort, BREAKDOWN_COLUMNS)
    .map(
      (r) =>
        `<tr><td>${esc(r.label || "")}</td><td class="num">${esc(fmtInt(r.turns))}</td>` +
        `<td class="num">${esc(fmtInt(r.tokens))}</td><td class="num">${esc(fmtUsd(r.costUsd))}</td></tr>`,
    )
    .join("");
  const cols =
    headCell(table, "name", head, sort, esc, false) +
    headCell(table, "turns", "Turns", sort, esc, true) +
    headCell(table, "tokens", "Tokens", sort, esc, true) +
    headCell(table, "cost", "Cost", sort, esc, true);
  return `<div class="mdTable costLbTable"><table><thead><tr>${cols}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/**
 * Both breakdowns for one window summary, each under its own heading. A missing summary draws nothing. `sorts` maps a
 * table key to its sort; a table with none starts by cost, largest first.
 */
export function breakdownHtml(win, deps) {
  if (!win) return "";
  return SECTIONS.map(({ key, title, head, empty }) => {
    const rows = Array.isArray(win[key]) ? win[key] : [];
    const sort = deps.sorts?.[key] || DEFAULT_SORT;
    const body = rows.length ? tableHtml(rows, head, deps, key, sort) : `<div class="costLbSub">${deps.esc(empty)}</div>`;
    return `<div class="uxSectionHead">${deps.esc(title)}</div>${body}`;
  }).join("");
}
