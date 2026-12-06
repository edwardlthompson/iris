/**
 * Pure sort helpers for the app's lists. Kept free of DOM access so the rules are unit-tested.
 */

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Alphabetical copy of `items`, ordered by `labelOf(item)`. */
export function sortAlpha(items, labelOf = (x) => x) {
  return [...(items || [])].sort((a, b) => collator.compare(String(labelOf(a) ?? ""), String(labelOf(b) ?? "")));
}

export const PROGRAM_SORTS = ["name", "left-asc", "left-desc"];
export const DEFAULT_PROGRAM_SORT = "name";
export const PROGRAM_SORT_OPTIONS = [
  ["name", "A–Z"],
  ["left-asc", "Remaining ↑"],
  ["left-desc", "Remaining ↓"],
];

export function normalizeProgramSort(value) {
  return PROGRAM_SORTS.includes(value) ? value : DEFAULT_PROGRAM_SORT;
}

/** Remaining share of a program's meter, 0–100, or null when it has no meter. Weekly first, then 5-hour. Prepaid dollars sort by remainingUsd when present. */
export function remainingPct(item) {
  if (item?.remainingUsd != null && Number.isFinite(Number(item.remainingUsd))) {
    return Number(item.remainingUsd);
  }
  const raw = item?.d7Left ?? item?.h5Left;
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  return Number(raw);
}

/**
 * Order programs by name, or by remaining share ascending or descending.
 * Programs without a meter always sort last; ties fall back to name.
 */
export function sortPrograms(items, mode, { label = (x) => x.name || x.label || x.id || "", left = remainingPct } = {}) {
  const m = normalizeProgramSort(mode);
  return [...(items || [])].sort((a, b) => {
    const byName = collator.compare(String(label(a) ?? ""), String(label(b) ?? ""));
    if (m === "name") return byName;
    const la = left(a);
    const lb = left(b);
    if (la == null && lb == null) return byName;
    if (la == null) return 1;
    if (lb == null) return -1;
    const diff = m === "left-asc" ? la - lb : lb - la;
    return diff || byName;
  });
}

const PROGRAM_SORT_KEY = "iris.programSort";

export function loadProgramSort(storage = globalThis.localStorage) {
  try {
    return normalizeProgramSort(storage?.getItem(PROGRAM_SORT_KEY));
  } catch {
    return DEFAULT_PROGRAM_SORT;
  }
}

export function saveProgramSort(mode, storage = globalThis.localStorage) {
  const value = normalizeProgramSort(mode);
  try {
    storage?.setItem(PROGRAM_SORT_KEY, value);
  } catch {
    /* storage unavailable: the choice applies for this session only */
  }
  return value;
}
