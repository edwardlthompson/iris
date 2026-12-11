// Cloud Mode preference, pure logic (no DOM). Local is the default and a fresh install never starts in Cloud.
// Cloud and Auto spend cloud provider tokens, so entering either one needs an explicit confirmation first.

export const CLOUD_MODES = [
  { id: "local", label: "Local", hint: "PC host only. Never uses cloud agents or cloud APIs." },
  { id: "cloud", label: "Cloud", hint: "Always cloud paths. Costs more than the PC host and bills your cloud accounts." },
  { id: "auto", label: "Auto", hint: "Local while the host is reachable. Asks before switching to cloud." },
];

export const DEFAULT_CLOUD_MODE = "local";
export const CLOUD_MODE_STORAGE_KEY = "iris.cloudMode";

const MODE_IDS = CLOUD_MODES.map((m) => m.id);

/** A stored or received mode. Unknown or missing values fall back to Local. */
export function cleanCloudMode(value) {
  return MODE_IDS.includes(value) ? value : DEFAULT_CLOUD_MODE;
}

/**
 * True when a change of mode must show the cloud-cost confirmation first.
 * Entering Cloud or Auto from Local always asks. Moving between Cloud and Auto asks only when the
 * user has turned on "confirm every time I enter Cloud mode".
 */
export function needsCloudConfirm(from, to, confirmEveryTime = false) {
  const next = cleanCloudMode(to);
  const prev = cleanCloudMode(from);
  if (next === "local" || next === prev) return false;
  if (prev === "local") return true;
  return confirmEveryTime;
}

/** The header pill: green PC HOST for Local, a warning CLOUD MODE pill for Cloud, and AUTO for Auto. */
export function cloudModeBadge(value) {
  const mode = cleanCloudMode(value);
  if (mode === "cloud") return { text: "CLOUD MODE", tone: "warn", icon: "warning" };
  if (mode === "auto") return { text: "AUTO", tone: "warn", icon: "warning" };
  return { text: "PC HOST", tone: "ok", icon: "" };
}

/** Text for the one-line explanation under the mode selector in Settings. */
export function cloudModeHint(value) {
  const mode = cleanCloudMode(value);
  return CLOUD_MODES.find((m) => m.id === mode).hint;
}

/** Reads the saved mode from a Storage-like object. Missing storage or a bad value gives Local. */
export function loadCloudMode(storage) {
  try {
    return cleanCloudMode(storage?.getItem(CLOUD_MODE_STORAGE_KEY));
  } catch {
    return DEFAULT_CLOUD_MODE;
  }
}

/** Saves the mode to a Storage-like object. Returns the mode that was stored. */
export function saveCloudMode(storage, value) {
  const mode = cleanCloudMode(value);
  try {
    storage?.setItem(CLOUD_MODE_STORAGE_KEY, mode);
  } catch {
    // Storage can be full or blocked. The in-memory mode still applies for this session.
  }
  return mode;
}
