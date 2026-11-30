/**
 * How a streamed thought reaches the screen: a typewriter pace a little faster than a person reads, a short
 * pause after each line, and a catch-up when text piles up unseen. Pure, so the rules can be tested in node.
 */

/** Characters a second at rest: a little faster than a person reads. */
export const REVEAL_CPS = 34;
/** The pause after a finished line, so the reply arrives line by line. */
export const LINE_PAUSE_MS = 220;
/** Every this many unseen characters, the reveal speeds up one step so it never falls far behind. */
export const CATCH_UP_CHARS = 280;
/** The fastest the reveal runs, as a multiple of the resting pace. */
export const MAX_SPEEDUP = 8;
/** A frame that stalls (a background tab) moves the text at most this long, so it never jumps ahead. */
const MAX_FRAME_MS = 100;

/** Characters a second for this much unseen text. */
export function revealSpeed(backlog) {
  const unseen = Math.max(0, Number(backlog) || 0);
  return REVEAL_CPS * Math.min(MAX_SPEEDUP, 1 + unseen / CATCH_UP_CHARS);
}

/**
 * Moves one thought's reveal forward by `dtMs`. `state` is { shown, pause, carry }: characters on screen, ms
 * left in a line pause, and the fraction of a character carried to the next frame. Returns the new state.
 */
export function advanceReveal(state, text, dtMs) {
  const full = String(text ?? "");
  const shown0 = Math.min(Math.max(0, Math.floor(Number(state?.shown) || 0)), full.length);
  const dt = Math.max(0, Math.min(Number(dtMs) || 0, MAX_FRAME_MS));
  const pause0 = Math.max(0, (Number(state?.pause) || 0) - dt);
  if (pause0 > 0 || shown0 >= full.length) return { shown: shown0, pause: pause0, carry: 0 };

  const budget = (Number(state?.carry) || 0) + (dt * revealSpeed(full.length - shown0)) / 1000;
  let whole = Math.floor(budget);
  let carry = budget - whole;
  let shown = shown0;
  let pause = 0;
  while (whole > 0 && shown < full.length) {
    const ch = full[shown];
    shown += 1;
    whole -= 1;
    if (ch === "\n") {
      pause = LINE_PAUSE_MS;
      carry = 0;
      break;
    }
  }
  return { shown, pause, carry: shown >= full.length ? 0 : carry };
}

/** True while some of the text is still to come. */
export function isRevealing(shown, text) {
  return Number(shown) < String(text ?? "").length;
}
