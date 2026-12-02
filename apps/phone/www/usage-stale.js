// Text for a usage chip whose reading is kept from earlier, not live. Pure: the caller passes the time.

/** How old a kept reading is, in words a person reads at a glance: "45 min", "2 h", "3 d". */
export function staleAge(asOf, now) {
  if (asOf == null) return null;
  const t = Number(asOf);
  if (!Number.isFinite(t)) return null;
  const mins = Math.max(1, Math.floor((now - t) / 60_000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/** The chip's words for a kept reading: "stale · 2 h". */
export function staleLabel(asOf, now) {
  const age = staleAge(asOf, now);
  return age ? `stale · ${age}` : "stale";
}

/** The tooltip for a kept reading. For Claude Code, the login is the thing the person can act on. */
export function staleTooltip(product) {
  if (product?.id === "claude") return "Run claude once to refresh the login.";
  return `${product?.name || product?.label || "Usage"}: last reading, not refreshed.`;
}
