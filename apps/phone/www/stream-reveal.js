/**
 * How a streamed thought reaches the screen: a steady typewriter pace, with a short pause after each line,
 * so the reply arrives line by line. The pace never rises with the text waiting. Pure, so the rules can be
 * tested in node.
 */

/** Characters a second. Steady: it does not speed up when text piles up unseen. */
export const REVEAL_CPS = 34;
/** Characters a second when read aloud keeps up with the text: the Live view types and the voice reads at this pace. */
export const KEEP_UP_CPS = 32;
/** The pause after a finished line, so the reply arrives line by line. */
export const LINE_PAUSE_MS = 220;
/** A frame that stalls (a background tab) moves the text at most this long, so it never jumps ahead. */
const MAX_FRAME_MS = 100;

/**
 * Moves one thought's reveal forward by `dtMs`. `state` is { shown, pause, carry }: characters on screen, ms
 * left in a line pause, and the fraction of a character carried to the next frame. Returns the new state.
 */
export function advanceReveal(state, text, dtMs, cps = REVEAL_CPS) {
  const full = String(text ?? "");
  const shown0 = Math.min(Math.max(0, Math.floor(Number(state?.shown) || 0)), full.length);
  const dt = Math.max(0, Math.min(Number(dtMs) || 0, MAX_FRAME_MS));
  const pause0 = Math.max(0, (Number(state?.pause) || 0) - dt);
  if (pause0 > 0 || shown0 >= full.length) return { shown: shown0, pause: pause0, carry: 0 };

  const rate = Number.isFinite(cps) && cps > 0 ? cps : REVEAL_CPS;
  const budget = (Number(state?.carry) || 0) + (dt * rate) / 1000;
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

/** The typing speed for a reveal: keep-up's pace when keep-up is on, else the steady pace. */
export function revealCpsFor(keepUp) {
  return keepUp ? KEEP_UP_CPS : REVEAL_CPS;
}

/** True while some of the text is still to come. */
export function isRevealing(shown, text) {
  return Number(shown) < String(text ?? "").length;
}
