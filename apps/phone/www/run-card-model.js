/** Pure helpers for the in-chat run card (elapsed timer + running-terminal tally). */

export function formatElapsed(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function runCountLabel(n) {
  return n === 1 ? "1 terminal running" : `${n} terminals running`;
}

/**
 * Terminals to show in the run card. Prefers the host's per-terminal list; when the host
 * sends none, falls back to the single active turn so the card still shows something.
 */
export function normalizeRunners(runners, fallback) {
  const list = Array.isArray(runners)
    ? runners
        .filter((r) => r && typeof r.label === "string" && r.label)
        .map((r) => ({
          label: r.label.slice(0, 60),
          activity: r.activity ? String(r.activity).slice(0, 140) : "",
          since: typeof r.since === "number" ? r.since : null,
        }))
    : [];
  if (list.length) return list;
  if (fallback?.busy) {
    return [
      {
        label: fallback.label || "Agent",
        activity: fallback.activity ? String(fallback.activity).slice(0, 140) : "",
        since: typeof fallback.since === "number" ? fallback.since : null,
      },
    ];
  }
  return [];
}

/** The run card's title: the stage the host reports (for example "Routing to …"), or the idle wording. */
export function runTitle(stage) {
  const text = String(stage || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return text || "Agent is running";
}

/**
 * Whether the run card stays up: this phone sent a prompt whose reply has not landed (holdRun), or the host reports
 * Iris's own turn as busy. Stop hides it at once. Both are read on every repaint, so a repaint or a reload cannot hide
 * a run that is still going.
 */
export function runCardBusy({ userStopped = false, holdRun = false, hostBusy = false } = {}) {
  return !userStopped && Boolean(holdRun || hostBusy);
}

/** The status line after Stop. It names any agent that keeps running in its own app, since Stop cannot end that run. */
export function stopStatusText(stillRunning) {
  const names = Array.isArray(stillRunning)
    ? stillRunning.map((n) => String(n || "").trim()).filter(Boolean)
    : [];
  if (!names.length) return "Stopped";
  return `Stopped Iris's turn. Still running in another app: ${names.join(", ")}. Stop that agent in its own app.`;
}
