// Cloud budget, pure logic (no DOM). BUILD_PLAN #30: per-path meters, a near-cap notice with a stop-and-switch, and an
// optional daily cloud spend cap. The cap is a local setting. The host enforces it on each cloud prompt.

export const CLOUD_CAP_STORAGE_KEY = "iris.cloudDailyCapUsd";
/** The share of the daily cap at which the notice appears. */
export const NEAR_CAP_PCT = 80;

/** A cap in dollars, or null when no cap is set. Zero, negative and non-numbers mean no cap. */
export function cleanDailyCap(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Reads the saved cap from a Storage-like object. Missing storage or a bad value gives no cap. */
export function loadCloudDailyCap(storage) {
  try {
    return cleanDailyCap(storage?.getItem(CLOUD_CAP_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Saves the cap, or removes it when it is off. Returns the cap in dollars, or null. */
export function saveCloudDailyCap(storage, value) {
  const cap = cleanDailyCap(value);
  try {
    if (cap === null) storage?.removeItem(CLOUD_CAP_STORAGE_KEY);
    else storage?.setItem(CLOUD_CAP_STORAGE_KEY, String(cap));
  } catch {
    // Storage can be full or blocked. The caller still keeps the cap for this session.
  }
  return cap;
}

/** Spend against the cap: the share used, what is left, and whether it is ok, near (80%+) or spent (100%). */
export function cloudSpendState({ spentUsd, capUsd }) {
  const spent = Math.max(0, Number(spentUsd) || 0);
  const cap = cleanDailyCap(capUsd);
  if (cap === null) return { pct: null, remainingUsd: null, state: "ok" };
  const pct = Math.min(100, Math.round((spent / cap) * 100));
  const remainingUsd = Math.max(0, Math.round((cap - spent) * 100) / 100);
  const state = pct >= 100 ? "spent" : pct >= NEAR_CAP_PCT ? "near" : "ok";
  return { pct, remainingUsd, state };
}

/** A model id as a meter shows it: the pool prefix is dropped, so "pool:venice/alpha" reads "venice/alpha". */
export function pathLabel(id) {
  return String(id ?? "").replace(/^pool:/, "");
}

/**
 * One meter per cloud path, from today's usage: its tokens and dollars, its share of the cap (null with no cap), and
 * its share of all cloud spend.
 */
export function cloudPathMeters(paths, capUsd) {
  const cap = cleanDailyCap(capUsd);
  const rows = Array.isArray(paths) ? paths : [];
  const usdOf = (p) => Math.max(0, Number(p?.usd) || 0);
  const total = rows.reduce((sum, p) => sum + usdOf(p), 0);
  return rows.map((p) => {
    const usd = usdOf(p);
    return {
      id: String(p?.id ?? ""),
      label: String(p?.label || pathLabel(p?.id)),
      usd: Math.round(usd * 100) / 100,
      tokens: Math.max(0, Math.round(Number(p?.tokens) || 0)),
      pct: cap === null ? null : Math.min(100, Math.round((usd / cap) * 100)),
      sharePct: total > 0 ? Math.round((usd / total) * 100) : 0,
    };
  });
}

/**
 * The notice for the daily cap: nothing until the cap is near, then the share used. Cloud prompts stop at the cap (the
 * host enforces it), and the notice offers a switch to Local, which runs on the PC. The day is the PC's local day, like
 * the monthly total, which resets at local midnight, so the notice says midnight.
 */
export function stopAndSwitchNotice({ spentUsd, capUsd }) {
  const cap = cleanDailyCap(capUsd);
  const state = cloudSpendState({ spentUsd, capUsd });
  if (state.state === "ok") return { show: false };
  const used = `$${Math.max(0, Number(spentUsd) || 0).toFixed(2)}`;
  const text =
    state.state === "spent"
      ? `Today's cloud cap of $${cap} is spent (${used} used). Cloud prompts stop until the day resets at midnight. Switch to Local to keep working on the PC.`
      : `${state.pct}% of today's cloud cap is used (${used} of $${cap}). Cloud prompts stop at the cap. Switch to Local to keep working on the PC.`;
  return { show: true, text, switchTo: "local" };
}
