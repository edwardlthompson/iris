// Which Model Ladder snapshot to draw: the host's current copy, or the one bundled with the app, whichever is newer. A copy
// counts only when it carries category cards. Pure, so the choice is tested in node.

function isSnapshot(value) {
  return Boolean(value) && typeof value === "object" && Boolean(value.byCategory) && typeof value.byCategory === "object";
}

/** The newer of the two snapshots. The bundled copy wins a tie, so a reply the same age never causes a redraw. */
export function pickLadderSnapshot(bundled, live) {
  const bundledOk = isSnapshot(bundled);
  const liveOk = isSnapshot(live);
  if (!liveOk) return bundledOk ? bundled : null;
  if (!bundledOk) return live;
  return Number(live.savedAt) > Number(bundled.savedAt) ? live : bundled;
}
