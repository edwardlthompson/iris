// Cloud Mode preference, pure logic (no DOM). Local is the default and a fresh install never starts in Cloud.
// Cloud and Auto spend cloud provider tokens, so entering either one needs an explicit confirmation first.

export const CLOUD_MODES = [
  { id: "local", label: "Local", hint: "PC host only. Never uses cloud agents or cloud APIs." },
  { id: "cloud", label: "Cloud", hint: "Always cloud paths. Costs more than the PC host and bills your cloud accounts." },
  { id: "auto", label: "Auto", hint: "Uses the PC host when connected, and automatically falls back to Cloud when unreachable." },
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

/** The label the Settings row shows. The menu reads it each time it draws, so a changed mode shows at once. */
export function cloudModeRowValue(value) {
  const mode = cleanCloudMode(value);
  return CLOUD_MODES.find((m) => m.id === mode).label;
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

/** The prompt shown when the phone loses the PC host while in Local. */
export const UNREACHABLE_PROMPT = "Host unreachable. Switch to Cloud?";

/**
 * What the phone does when the PC host becomes unreachable. Local asks first. Auto waits, because it has no cloud
 * route yet, so sends wait for the host. Cloud is already on cloud paths, so there is nothing to switch.
 */
export function unreachableAction(value) {
  const mode = cleanCloudMode(value);
  if (mode === "auto") return "cloud";
  if (mode === "cloud") return "none";
  return "prompt";
}

/** The persistent line under the header while a cloud mode is on. Local shows nothing. */
export function cloudBannerText(value, hostUnreachable = false) {
  const mode = cleanCloudMode(value);
  if (mode === "cloud") return "Cloud mode: work runs on cloud agents and bills your cloud accounts.";
  if (mode === "auto") {
    return hostUnreachable
      ? "Auto mode: PC host unreachable — routing via Cloud."
      : "Auto mode: using PC host (Cloud fallback ready if unreachable).";
  }
  return "";
}

/**
 * The prompt fields Cloud mode adds. Cloud (or Auto when PC host is unreachable) routes via cloud (BUILD_PLAN #70).
 */
export function cloudPromptFields(mode, dailyCapUsd = null, hostUnreachable = false) {
  const clean = cleanCloudMode(mode);
  if (clean !== "cloud" && !(clean === "auto" && hostUnreachable)) return {};
  const cap = Number(dailyCapUsd);
  return Number.isFinite(cap) && cap > 0 ? { cloudMode: "cloud", cloudDailyCapUsd: cap } : { cloudMode: "cloud" };
}

/**
 * The fields Cloud mode adds to an image_generate request (BUILD_PLAN #28, #70).
 */
export function cloudImageFields(mode, dailyCapUsd = null, hostUnreachable = false) {
  return cloudPromptFields(mode, dailyCapUsd, hostUnreachable);
}

let firstCloudWarningShown = false;
/** True once per session before the first cloud call (cloud-mode.md criterion 8, BUILD_PLAN #117). */
export function needsFirstCloudWarning(mode) {
  const clean = cleanCloudMode(mode);
  return (clean === "cloud" || clean === "auto") && !firstCloudWarningShown;
}
export function markFirstCloudWarningShown() {
  firstCloudWarningShown = true;
}
export function resetFirstCloudWarningForTest() {
  firstCloudWarningShown = false;
}
