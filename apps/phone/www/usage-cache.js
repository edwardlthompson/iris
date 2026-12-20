/** Local cache for `#usageBar` so quota rings render on frame 1 at boot and never vanish during host reconnects. */
export const LAST_USAGE_KEY = "iris.lastUsage";
const STALE_AFTER_MS = 120_000;

export function hasVisibleUsageProducts(usage) {
  return Boolean(Array.isArray(usage?.products) && usage.products.some((p) => p && !p.hidden));
}

export function saveCachedUsage(storage, usage, now = Date.now()) {
  if (!storage || !hasVisibleUsageProducts(usage)) return false;
  try {
    storage.setItem(LAST_USAGE_KEY, JSON.stringify({ savedAt: now, usage }));
    return true;
  } catch {
    return false;
  }
}

export function loadCachedUsage(storage, now = Date.now()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LAST_USAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const savedAt = Number(parsed?.savedAt);
    const usage = parsed?.usage;
    if (!hasVisibleUsageProducts(usage)) return null;
    const isStale = Number.isFinite(savedAt) && now - savedAt >= STALE_AFTER_MS;
    if (!isStale) return usage;
    return {
      ...usage,
      products: usage.products.map((p) => ({
        ...p,
        stale: true,
        asOf: p.asOf ?? savedAt,
      })),
    };
  } catch {
    return null;
  }
}

export function summarizeUsageMeters(usage) {
  const visible = Array.isArray(usage?.products) ? usage.products.filter((p) => p && !p.hidden) : [];
  if (!visible.length) return "Tap to refresh";
  return `${visible.length} active`;
}
