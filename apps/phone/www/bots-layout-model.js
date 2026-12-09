/**
 * Bots view layout, pure logic (no DOM). The left rail has two tabs, Chat and Schedule, and both rails can be dragged
 * wider or narrower. Widths are kept on this device, clamped to bounds so a bad saved value never hides a column.
 */

export const RAIL_TABS = [
  { id: "chat", label: "Chat" },
  { id: "schedule", label: "Schedule" },
];

/** Bounds and defaults, in CSS pixels, for the two resizable columns. */
export const RAIL_WIDTH = { min: 220, max: 520, def: 300 };
export const FILES_WIDTH = { min: 200, max: 420, def: 265 };
export const RAIL_WIDTH_KEY = "iris.botsRailWidth";
export const FILES_WIDTH_KEY = "iris.botsFilesWidth";

/** Any value that is not a known tab reads as Chat. */
export function normalizeRailTab(value) {
  return value === "schedule" ? "schedule" : "chat";
}

/** The tab a bot belongs under: a bot with a schedule is a Schedule bot, anything else is a Chat bot. */
export function railTabForBot(hasSchedule) {
  return hasSchedule ? "schedule" : "chat";
}

/** A width clamped to the bounds and rounded to whole pixels. A value that is not a number takes the default. */
export function clampPaneWidth(value, bounds) {
  const n = Number(value);
  if (!Number.isFinite(n)) return bounds.def;
  return Math.round(Math.min(bounds.max, Math.max(bounds.min, n)));
}

/** The saved width for a column, or its default when nothing is saved or storage cannot be read. */
export function readPaneWidth(storage, key, bounds) {
  try {
    const raw = storage?.getItem(key);
    if (raw == null) return bounds.def;
    return clampPaneWidth(raw, bounds);
  } catch {
    return bounds.def;
  }
}

/** Saves a column width and returns the width kept. A storage that refuses the write only loses the save. */
export function savePaneWidth(storage, key, value, bounds) {
  const width = clampPaneWidth(value, bounds);
  try {
    storage?.setItem(key, String(width));
  } catch {
    /* storage unavailable or full: the width lasts for this session only */
  }
  return width;
}

/**
 * The width a drag should set. `startWidth` is the column width when the drag began, `startX` the pointer's x then,
 * and `x` the pointer's x now. `fromRight` is true when the handle sits on the column's right edge and dragging right
 * widens it; false when it sits on the left edge (the files column), where dragging left widens it.
 */
export function dragWidth({ startWidth, startX, x, fromRight = true }, bounds) {
  const delta = Number(x) - Number(startX);
  return clampPaneWidth(Number(startWidth) + (fromRight ? delta : -delta), bounds);
}
