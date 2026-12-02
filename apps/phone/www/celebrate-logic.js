// Pure logic for the release celebration (Sprint 28, row 34). No DOM and no sound: the caller passes what it knows.

/** The celebration runs this long, in milliseconds. */
export const CELEBRATE_MS = 3000;
/** How many celebrated tags the phone remembers, so a reload does not repeat one. */
export const CELEBRATED_KEEP = 50;
/** The confetti colours. */
export const CONFETTI_COLORS = ["#ff5a5f", "#ffb400", "#2ec4b6", "#4361ee", "#9b5de5"];

/** Celebrated tags from stored text. A value that is not a list of strings gives an empty list. */
export function parseTags(raw) {
  try {
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    return rows.filter((t) => typeof t === "string").slice(-CELEBRATED_KEEP);
  } catch {
    return [];
  }
}

/** The name of one release: its repo and its tag. */
export function releaseKey(event) {
  return `${event.repo}#${event.tag}`;
}

/** Whether a release event celebrates: a finished release whose tag has not been celebrated yet. */
export function shouldCelebrate(event, tags) {
  return event?.outcome === "finished" && !tags.includes(releaseKey(event));
}

/** The celebrated tags with this release added last, kept to CELEBRATED_KEEP. */
export function rememberTag(tags, event) {
  const key = releaseKey(event);
  return [...tags.filter((t) => t !== key), key].slice(-CELEBRATED_KEEP);
}

/** The feed line for a finished release. */
export function finishedNote(event) {
  return `${event.repo} ${event.tag} is out`;
}

/** The feed line for a failed release. A failure shows this line and nothing more. */
export function failureNote(event) {
  return `Release failed: ${event.repo} ${event.tag}`;
}

/**
 * What to do with a release event: "play" while the app is in front, "wait" while it is in the background (the
 * celebration plays on the next foreground), "none" when there is nothing to celebrate.
 */
export function planCelebration({ event, tags, hidden }) {
  if (!shouldCelebrate(event, tags)) return { action: "none" };
  return { action: hidden ? "wait" : "play" };
}

/**
 * Confetti pieces for one burst. `rand` returns a number from 0 up to, not including, 1. Each piece starts just above
 * the top edge, so the burst falls into view.
 */
export function confettiPieces(count, rand) {
  const pieces = [];
  for (let i = 0; i < count; i++) {
    pieces.push({
      x: rand(),
      y: -0.05 - rand() * 0.2,
      vx: (rand() - 0.5) * 0.4,
      vy: 0.3 + rand() * 0.5,
      spin: (rand() - 0.5) * 12,
      size: 6 + rand() * 6,
      color: CONFETTI_COLORS[Math.floor(rand() * CONFETTI_COLORS.length)],
    });
  }
  return pieces;
}

/** The cheer as notes: a rising arpeggio, then a held chord. Times are seconds from the start. */
export function cheerNotes() {
  const root = 392;
  const pitch = (semitones) => root * 2 ** (semitones / 12);
  const arpeggio = [0, 4, 7, 12].map((s, i) => ({ freq: pitch(s), start: i * 0.09, dur: 0.22, gain: 0.18 }));
  const chord = [0, 4, 7, 12].map((s) => ({ freq: pitch(s), start: 0.45, dur: 1.1, gain: 0.12 }));
  return [...arpeggio, ...chord];
}
