/**
 * Pure sort helpers for the app's lists. Kept free of DOM access so the rules are unit-tested.
 */

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Alphabetical copy of `items`, ordered by `labelOf(item)`. */
export function sortAlpha(items, labelOf = (x) => x) {
  return [...(items || [])].sort((a, b) => collator.compare(String(labelOf(a) ?? ""), String(labelOf(b) ?? "")));
}

export const PROGRAM_SORTS = ["name", "left-asc", "left-desc", "source-order"];
export const DEFAULT_PROGRAM_SORT = "name";
export const PROGRAM_SORT_OPTIONS = [
  ["name", "A–Z"],
  ["left-asc", "Remaining ↑"],
  ["left-desc", "Remaining ↓"],
  ["source-order", "Ladder"],
];

const PROGRAM_TO_SOURCE = Object.freeze({
  claude: "leg:claude",
  cursor: "leg:cursor",
  antigravity: "leg:antigravity",
  "antigravity-cli": "leg:antigravity",
  grok: "leg:grok",
  codex: "leg:codex",
  venice: "pool",
  pool: "pool",
  litellm: "pool",
  ollama: "leg:ollama",
  muse: "vendor:muse",
});

/** Maps a usage dial group/product to its routing source id for Ladder sorting (S91-05). */
export function programSourceId(item) {
  const key = String(item?.mark || item?.program || item?.key || item?.id || "").toLowerCase();
  if (Object.hasOwn(PROGRAM_TO_SOURCE, key)) return PROGRAM_TO_SOURCE[key];
  if (key.startsWith("ag-") || key.startsWith("agy")) return "leg:antigravity";
  if (key.startsWith("claude")) return "leg:claude";
  if (key.startsWith("cursor")) return "leg:cursor";
  if (key.startsWith("grok")) return "leg:grok";
  if (key.startsWith("codex")) return "leg:codex";
  if (key.startsWith("venice") || key.startsWith("pool")) return "pool";
  if (key.startsWith("ollama")) return "leg:ollama";
  if (key.startsWith("muse")) return "vendor:muse";
  return "";
}

export function normalizeProgramSort(value) {
  return PROGRAM_SORTS.includes(value) ? value : DEFAULT_PROGRAM_SORT;
}

/** Remaining share of a program's meter, 0–100, or null when it has no meter. Weekly first, then 5-hour. Venice keeps d7Left as a soft ring %, so dollars never sort against percents. */
export function remainingPct(item) {
  const raw = item?.d7Left ?? item?.h5Left;
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  return Number(raw);
}

/**
 * Order programs by name, by remaining share ascending/descending, or by the configured routing source ladder.
 * Programs without a meter (or not on the source ladder) always sort last; ties fall back to name.
 */
export function sortPrograms(
  items,
  mode,
  { label = (x) => x.name || x.label || x.id || "", left = remainingPct, sourceOrder = [] } = {},
) {
  const m = normalizeProgramSort(mode);
  const rankMap = new Map(
    (Array.isArray(sourceOrder) ? sourceOrder : []).map((id, i) => [id, i]),
  );
  return [...(items || [])].sort((a, b) => {
    const byName = collator.compare(String(label(a) ?? ""), String(label(b) ?? ""));
    if (m === "name") return byName;
    if (m === "source-order") {
      const sa = programSourceId(a);
      const sb = programSourceId(b);
      const ra = rankMap.has(sa) ? rankMap.get(sa) : Number.POSITIVE_INFINITY;
      const rb = rankMap.has(sb) ? rankMap.get(sb) : Number.POSITIVE_INFINITY;
      if (ra !== rb) return ra - rb;
      return byName;
    }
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
