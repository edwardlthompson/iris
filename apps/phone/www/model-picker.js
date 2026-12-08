import { cleanDisabledTiers } from "./routing-tiers-model.js";

/**
 * Models Manual may offer. A model with no quota left is left out. A model in a tier the
 * person switched off is left out. The rest run from the highest benchmark to the lowest.
 * A list that reports no quota at all (the offline fallback) is kept, still filtered by tier.
 */
export function manualModels(models, disabledTiers = []) {
  const list = Array.isArray(models) ? models : [];
  const off = new Set(cleanDisabledTiers(disabledTiers));
  const reportsQuota = list.some((m) => typeof m?.remainingPct === "number");
  const kept = list.filter((m) => {
    if (!m || typeof m !== "object") return false;
    if (m.heldMinutes) return false;
    if (typeof m.remainingPct === "number" && m.remainingPct <= 0) return false;
    if (reportsQuota && typeof m.remainingPct !== "number") return false;
    if (m.level && off.has(m.level)) return false;
    return true;
  });
  kept.sort((a, b) => {
    const byScore = (b.score ?? -1) - (a.score ?? -1);
    if (byScore) return byScore;
    return String(a.label || a.id || "").localeCompare(String(b.label || b.id || ""));
  });
  return kept;
}
