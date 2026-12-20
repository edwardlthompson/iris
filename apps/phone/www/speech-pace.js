/**
 * Adaptive speech pacing for Live view "Keep up with text" (#110).
 * Pure module: computes playback rate (1.0x..3.0x) from queued character backlog
 * and trims runaway backlogs (>1,200 chars) with a single "Skipping ahead." notice.
 */

export const MAX_CATCH_UP_RATE = 3.0;
export const FULL_SPEED_BACKLOG_CHARS = 600;
export const DEFAULT_MAX_BACKLOG_CHARS = 1_200;
export const SKIP_AHEAD_LINE = "Skipping ahead.";

/**
 * Returns `1.0` when nothing is waiting, rising linearly to `3.0` at `600` waiting characters.
 */
export function catchUpRate(backlogChars) {
  const chars = Number(backlogChars);
  if (!Number.isFinite(chars) || chars <= 0) return 1.0;
  const ratio = Math.min(1, chars / FULL_SPEED_BACKLOG_CHARS);
  return Math.round((1 + 2 * ratio) * 100) / 100;
}

export function backlogCharCount(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return 0;
  let total = 0;
  for (const line of lines) total += String(line || "").length;
  return total;
}

/**
 * Drops the oldest waiting lines when total waiting characters exceed `maxChars` (~1,200),
 * keeping the newest lines (~half `maxChars`, minimum 1 newest line) and prepending one
 * short `"Skipping ahead."` line so dropped lines are never silent.
 */
export function trimBacklog(lines, maxChars = DEFAULT_MAX_BACKLOG_CHARS) {
  if (!Array.isArray(lines) || lines.length <= 1) return Array.isArray(lines) ? [...lines] : [];
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : DEFAULT_MAX_BACKLOG_CHARS;
  if (backlogCharCount(lines) <= limit) return [...lines];

  const targetKeepChars = Math.max(200, Math.floor(limit * 0.5));
  const kept = [];
  let keptChars = 0;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = String(lines[i] || "");
    if (line === SKIP_AHEAD_LINE) continue;
    if (kept.length > 0 && keptChars + line.length > targetKeepChars) break;
    kept.unshift(line);
    keptChars += line.length;
  }

  if (kept.length >= lines.length) return [...lines];
  return [SKIP_AHEAD_LINE, ...kept];
}
