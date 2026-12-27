/**
 * Adaptive speech pacing for Live view "Keep up with text" (#110).
 * Pure module. With the smooth reveal on, each line is paced to the time the Live view takes to reveal it (REVEAL_CPS), so
 * the voice and the text move at the same speed; a late voice catches up a little on each line. With the smooth reveal off,
 * the text appears at once, so the rate comes from the queued character backlog (1.0x..3.0x), and runaway backlogs
 * (>1,200 chars) are trimmed with a single "Skipping ahead." notice.
 */

import { LINE_PAUSE_MS, REVEAL_CPS } from "./stream-reveal.js";

export const MAX_CATCH_UP_RATE = 3.0;
export const FULL_SPEED_BACKLOG_CHARS = 600;
export const DEFAULT_MAX_BACKLOG_CHARS = 1_200;
export const SKIP_AHEAD_LINE = "Skipping ahead.";
/** The speed range the local Kokoro server accepts (voice_server.py clamps to it). Faster speech is the browser's job. */
export const NEURAL_SERVER_SPEED_MIN = 0.5;
export const NEURAL_SERVER_SPEED_MAX = 1.5;

/**
 * Returns `1.0` when nothing is waiting, rising linearly to `3.0` at `600` waiting characters.
 */
export function catchUpRate(backlogChars) {
  const chars = Number(backlogChars);
  if (!Number.isFinite(chars) || chars <= 0) return 1.0;
  const ratio = Math.min(1, chars / FULL_SPEED_BACKLOG_CHARS);
  return Math.round((1 + 2 * ratio) * 100) / 100;
}

/**
 * The playback rate for the line at the front of `waiting`. The count includes that line and the lines behind it: the line
 * about to be spoken is part of what the voice is behind the text on, so a long paragraph alone still gets the catch-up
 * rate. With Keep up with text off, the voice speaks at 1x.
 */
export function paceForNext(waiting, enabled) {
  if (!enabled) return 1.0;
  return catchUpRate(backlogCharCount(waiting));
}

/**
 * Splits a wanted playback rate between the local server and the browser. The server speeds speech up to 1.5x; keep-up
 * asks for up to 3x, and the rest is played on the audio element's playback rate, which keeps the pitch. Without this
 * the server's clamp quietly capped keep-up at 1.5x and the speech fell behind the text.
 */
export function splitNeuralRate(rate) {
  const wanted = Number.isFinite(rate) ? rate : 1.0;
  const serverSpeed = Math.min(NEURAL_SERVER_SPEED_MAX, Math.max(NEURAL_SERVER_SPEED_MIN, wanted));
  return { serverSpeed, clientRate: clientRateFor(wanted, serverSpeed) };
}

/**
 * The audio element's playback rate for a clip the server made at `appliedSpeed`: the clip already runs at that speed, so
 * the element adds only the rest of the wanted rate. Worked out when the line plays, not when its clip was asked for,
 * because keep-up can change the rate while the clip is on its way.
 */
export function clientRateFor(rate, appliedSpeed) {
  const wanted = Number.isFinite(rate) ? rate : 1.0;
  const applied = Number.isFinite(appliedSpeed) && appliedSpeed > 0 ? appliedSpeed : 1.0;
  return Math.round((wanted / applied) * 100) / 100;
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

/** The slowest and fastest playback rate any voice is asked for. The audio element and browser voices both allow it. */
export const MIN_PLAYBACK_RATE = 0.5;
export const MAX_PLAYBACK_RATE = 4.0;
/** The most a line may be shortened to catch up with the Live view: a fifth of its display time. */
export const MAX_CATCH_UP_SHARE = 0.2;
/** A device voice speaks about 15 characters a second at 1x until a line has been measured. */
export const DEVICE_MS_PER_CHAR = 1000 / 15;
const MS_PER_CHAR_MIN = 20;
const MS_PER_CHAR_MAX = 200;

function clampRate(rate) {
  if (!Number.isFinite(rate)) return 1.0;
  return Math.min(MAX_PLAYBACK_RATE, Math.max(MIN_PLAYBACK_RATE, Math.round(rate * 100) / 100));
}

/**
 * Milliseconds the Live view takes to reveal `text` at `cps` characters a second (the steady pace unless another is given):
 * its characters, then the pause after the line. Keep up with text paces the voice to this, so the voice and the text take
 * the same time over each line.
 */
export function displayMs(text, cps = REVEAL_CPS) {
  const rate = Number.isFinite(cps) && cps > 0 ? cps : REVEAL_CPS;
  return Math.round((String(text ?? "").length * 1000) / rate) + LINE_PAUSE_MS;
}

/** A sentence shorter than this joins a neighbour, so the neural voice is never asked for a clip of a few letters. */
export const MIN_PIECE_CHARS = 24;
/** The longest piece one neural clip covers. A longer run of words is cut at a space. */
export const MAX_PIECE_CHARS = 90;

/**
 * Cuts a line into the pieces the neural voice makes one clip each: its sentences, a long sentence cut at a space, and a very
 * short sentence joined to a neighbour. Each piece carries `chars`: the characters it covers in the line, with the space after
 * it, so the pieces' characters add up to the whole line. The first sentence's clip is then ready in a fraction of the time
 * the whole line's clip takes. Pure, so the rules can be tested in node.
 */
export function speechPieces(text, maxChars = MAX_PIECE_CHARS) {
  const words = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!words) return [];
  const pieces = [];
  for (const sentence of words.split(/(?<=[.!?])\s+/)) {
    for (const part of cutAtSpace(sentence, maxChars)) {
      const last = pieces.length - 1;
      if (last >= 0 && (pieces[last].length < MIN_PIECE_CHARS || part.length < MIN_PIECE_CHARS)) {
        pieces[last] = `${pieces[last]} ${part}`;
      } else {
        pieces.push(part);
      }
    }
  }
  return pieces.map((textOfPiece, i) => ({
    text: textOfPiece,
    chars: textOfPiece.length + (i < pieces.length - 1 ? 1 : 0),
  }));
}

/** Cuts text longer than `maxChars` at the last space before the limit, repeatedly. A run with no space is cut at the limit. */
function cutAtSpace(text, maxChars) {
  const parts = [];
  let rest = text;
  while (rest.length > maxChars) {
    const space = rest.lastIndexOf(" ", maxChars);
    const cut = space > 0 ? space : maxChars;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/**
 * Each piece's share of the Live view's display time, in ms. The shares add up to displayMs of the whole line, and the line
 * pause goes on the last piece. They come from running totals, so no rounding is lost between pieces.
 */
export function pieceDisplayMs(pieces, cps = REVEAL_CPS) {
  const rate = Number.isFinite(cps) && cps > 0 ? cps : REVEAL_CPS;
  let total = 0;
  let previous = 0;
  return pieces.map((piece, i) => {
    total += piece.chars;
    const at = Math.round((total * 1000) / rate);
    const span = at - previous + (i === pieces.length - 1 ? LINE_PAUSE_MS : 0);
    previous = at;
    return span;
  });
}

/**
 * How long a line may take to speak: its display time, or less when the voice is late. `deadline` is when the Live view
 * finishes revealing this line, in the same clock as `now`. A late voice may shorten the line by up to a fifth, so it
 * catches up over a few lines instead of all at once. Without a deadline the line takes its display time.
 */
export function paceTargetMs({ lineMs, deadline = null, now = 0 }) {
  if (!Number.isFinite(lineMs) || lineMs <= 0) return lineMs;
  if (!Number.isFinite(deadline)) return lineMs;
  return Math.min(lineMs, Math.max(lineMs * (1 - MAX_CATCH_UP_SHARE), deadline - now));
}

/** The playback rate that makes a clip `clipMs` long last `targetMs`. */
export function fitRate(clipMs, targetMs) {
  if (!(clipMs > 0) || !(targetMs > 0)) return 1.0;
  return clampRate(clipMs / targetMs);
}

/**
 * The rate a device voice needs for `chars` characters to take `targetMs`, given the milliseconds per character it has
 * measured at 1x.
 */
export function deviceRate(chars, targetMs, msPerChar = DEVICE_MS_PER_CHAR) {
  if (!(chars > 0) || !(targetMs > 0) || !(msPerChar > 0)) return 1.0;
  return clampRate((chars * msPerChar) / targetMs);
}

/**
 * Folds one measured line into a device voice's milliseconds per character at 1x. A line that took `spokenMs` at `rate`
 * takes `spokenMs * rate` at 1x. The engine's start-up time is inside that figure too, so the next line's rate absorbs it.
 * A reading outside a plausible range is ignored.
 */
export function learnMsPerChar(current, spokenMs, rate, chars) {
  if (!(spokenMs > 0) || !(rate > 0) || !(chars > 0)) return current;
  const observed = (spokenMs * rate) / chars;
  if (observed < MS_PER_CHAR_MIN || observed > MS_PER_CHAR_MAX) return current;
  return Math.round(((current + observed) / 2) * 100) / 100;
}

/**
 * The length of a WAV clip in milliseconds, read from its header, or null when the bytes are not a readable WAV. A data
 * chunk that claims more bytes than the clip holds (a streamed header) counts only the bytes present.
 */
export function wavDurationMs(buffer) {
  if (!buffer || buffer.byteLength < 12) return null;
  const view = new DataView(buffer);
  const tag = (at) =>
    String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let rate = 0;
  let frameBytes = 0;
  let dataBytes = 0;
  let at = 12;
  while (at + 8 <= view.byteLength) {
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    if (id === "fmt " && at + 24 <= view.byteLength) {
      const channels = view.getUint16(at + 10, true);
      rate = view.getUint32(at + 12, true);
      frameBytes = channels * (view.getUint16(at + 22, true) / 8);
    } else if (id === "data") {
      dataBytes = Math.min(size, view.byteLength - (at + 8));
      break;
    }
    at += 8 + size + (size % 2);
  }
  if (!(rate > 0) || !(frameBytes > 0) || !(dataBytes > 0)) return null;
  return Math.round((dataBytes / frameBytes / rate) * 1000);
}
