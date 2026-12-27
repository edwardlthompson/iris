/**
 * Column sorting for the cost tables. A header click sorts by its column, and a second click on the same column reverses
 * it. Numbers start largest first and names start A to Z. A missing value sorts last whichever way the table runs, and
 * rows with equal values keep their order. Pure: no DOM.
 */

/** The sort the cost tables start with: cost, largest first. */
export const DEFAULT_SORT = { key: "cost", dir: "desc" };

const missing = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v));

/**
 * The rows in the order the sort names, as a new array. `columns` maps each key to { kind: "text" | "num", value(row) }.
 * A key the table does not have leaves the rows in their order.
 */
export function sortRows(rows, sort, columns) {
  const col = sort ? columns[sort.key] : null;
  if (!col) return [...rows];
  const mul = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, v: col.value(row) }))
    .sort((a, b) => {
      const am = missing(a.v);
      const bm = missing(b.v);
      if (am || bm) return am === bm ? a.index - b.index : am ? 1 : -1;
      const c = col.kind === "text" ? String(a.v).localeCompare(String(b.v)) : a.v - b.v;
      return c !== 0 ? mul * c : a.index - b.index;
    })
    .map((x) => x.row);
}

/** The sort after a click on a header: the same column flips its direction, a new column starts in its natural order. */
export function nextSort(current, key, kind) {
  if (current && current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: kind === "text" ? "asc" : "desc" };
}

/** The arrow on the active header: ▼ for largest first or Z to A, ▲ for the other way. Other headers get none. */
export function sortArrow(sort, key) {
  if (!sort || sort.key !== key) return "";
  return sort.dir === "asc" ? " ▲" : " ▼";
}
