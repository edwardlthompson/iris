/**
 * The Devices page's words and numbers, kept pure so a test can check them: a device's name from its browser agent, the
 * countdown for a pairing code, and how long ago a device was last seen.
 */

/** "Android 17 · CPH2655" for an Android phone or tablet, "Browser" for anything else. */
export function deviceLabelFromAgent(agent) {
  const m = /Android ([\d.]+);\s*([^;)]*?)\s*(?:Build\/|[;)])/.exec(String(agent ?? ""));
  if (!m) return "Browser";
  // "wv" is the WebView marker, not a model.
  const model = m[2].trim().replace(/^wv$/, "");
  return model ? `Android ${m[1]} · ${model}` : `Android ${m[1]}`;
}

/** The pairing code's countdown as minutes and seconds, never below zero. */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * How long ago a device was last seen, in words short enough for one row. The host sends each time as an ISO string, and
 * a number of milliseconds is accepted too.
 */
export function timeAgo(at, now = Date.now()) {
  const ms = typeof at === "number" ? at : Date.parse(at);
  if (!Number.isFinite(ms)) return "unknown";
  const ago = now - ms;
  if (ago < 60_000) return "just now";
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min ago`;
  if (ago < 86_400_000) return `${Math.floor(ago / 3_600_000)} h ago`;
  return `${Math.floor(ago / 86_400_000)} d ago`;
}
