/**
 * The voice-engine cards: what each local voice says about itself, what the person can do with it, and how far along
 * an install is. Pure (no DOM, no socket), so the rules are tested in node. The host sends the engines and progress;
 * voice-engines-ui.js draws the result.
 */

/** A label for a rank: the best engine is the most natural, the others trade quality for speed. */
export function rankLabel(rank) {
  if (rank === 1) return "Best";
  if (rank === 2) return "Lighter";
  return "Basic";
}

/** The progress line for an engine: a percent (0 to 100) and the words to show. Error and ready are kept apart. */
export function progressLine(progress) {
  if (!progress) return null;
  const pct = Math.max(0, Math.min(100, Math.round(Number(progress.pct) || 0)));
  return {
    pct,
    detail: String(progress.detail || ""),
    error: progress.phase === "error",
    ready: progress.phase === "ready",
  };
}

/**
 * The card for one engine. `chosen` is the engine the Live view and bots speak with. `progress` is the latest
 * progress line for this engine, or null. `busy` means an install is running for some engine, so every install
 * button waits for it.
 */
export function engineCard(engine, { chosen = false, progress = null, busy = false } = {}) {
  const line = progressLine(progress);
  const base = {
    id: engine.id,
    label: engine.label,
    blurb: engine.blurb || "",
    rankLabel: rankLabel(engine.rank),
    downloadMb: Number(engine.downloadMb) || 0,
    chosen: Boolean(chosen),
    pct: line ? line.pct : null,
    detail: line ? line.detail : "",
    error: line ? line.error : false,
  };
  if (line && !line.ready && !line.error && line.pct < 100) {
    // An install or start is in progress for this engine.
    return { ...base, status: "Working…", actions: [], showProgress: true };
  }
  if (!engine.installed) {
    return {
      ...base,
      status: `Not installed · about ${base.downloadMb} MB`,
      actions: busy ? [] : [{ id: "install", label: "Install" }],
      showProgress: Boolean(line && line.error),
    };
  }
  if (!engine.running) {
    return {
      ...base,
      status: "Installed · stopped",
      actions: busy ? [] : [{ id: "start", label: "Start" }],
      showProgress: Boolean(line && line.error),
    };
  }
  const actions = [];
  if (!chosen) actions.push({ id: "use", label: "Use for read aloud" });
  actions.push({ id: "stop", label: "Stop" });
  return {
    ...base,
    status: chosen ? "Running · in use" : "Running",
    actions,
    showProgress: false,
  };
}

/** The cards for the engines, in the order the host gave them (best first). */
export function engineCards(engines, { chosenUrl = "", progress = {}, busy = null } = {}) {
  return (Array.isArray(engines) ? engines : []).map((e) =>
    engineCard(e, {
      chosen: Boolean(e.url) && e.url === chosenUrl,
      progress: progress[e.id] ?? null,
      busy: busy !== null,
    }),
  );
}

/** The read-aloud settings an engine sets: the neural quality and the engine's local address. */
export function settingsForEngine(engine) {
  return { quality: "neural", url: String(engine?.url || "") };
}
