/**
 * Collapse idle, as data. A leg is in use when it is connected or enabled and not disconnected in Iris; a local model is
 * in use when it is installed. Everything else is idle, and Collapse idle folds those rows into one line.
 */

/** True when a leg is in use: connected or enabled, and not disconnected in Iris. */
export function legIsOn(leg) {
  return !leg.disconnected && Boolean(leg.connected || leg.enabled);
}

/** The one line that stands for the folded rows, with its Show control; once they are shown the control reads Collapse. */
export function idleLineHtml(legCount, modelCount, showIdle) {
  const parts = [];
  if (legCount) parts.push(`${legCount} idle ${legCount === 1 ? "leg" : "legs"}`);
  if (modelCount) parts.push(`${modelCount} local ${modelCount === 1 ? "model" : "models"}`);
  if (!parts.length) return "";
  const text = `${parts.join(" and ")} ${showIdle ? "shown" : "collapsed"}`;
  const pressed = showIdle ? "true" : "false";
  const control = showIdle ? "Collapse" : "Show";
  return (
    `<div class="legSortRow legIdle" role="group" aria-label="Idle legs"><span class="hint">${text}</span>` +
    `<button type="button" class="legSortChip" data-idle-show aria-pressed="${pressed}">${control}</button></div>`
  );
}
