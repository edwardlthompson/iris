/**
 * Holds the Live view's typing until the voice has started a reply's first line, so the words and the voice begin together.
 * A voice that never starts cannot hold the text for good: the hold ends by itself after FIRST_CLIP_WAIT_MS. Pure apart from
 * the timer, which the tests replace, so the rules can be tested in node.
 */

/** The longest the typing waits for the voice to start. A neural clip takes about 1.2 s to make. */
export const FIRST_CLIP_WAIT_MS = 1_500;

/**
 * hold() starts a hold, held() says whether one is on, and open() ends it. `onOpen` runs once each time a hold ends: when
 * the voice started, when it failed, or when the wait ran out. A hold asked for again while one is on changes nothing.
 */
export function createRevealGate({
  onOpen = () => {},
  wait = FIRST_CLIP_WAIT_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let held = false;
  let timer = null;
  /** Each hold has its own number, so a timer from an earlier hold can never end a later one. */
  let generation = 0;

  const release = () => {
    if (!held) return;
    held = false;
    if (timer !== null) clearTimer(timer);
    timer = null;
    onOpen();
  };

  return {
    hold() {
      if (held) return;
      held = true;
      generation += 1;
      const mine = generation;
      timer = setTimer(() => {
        if (mine === generation) release();
      }, wait);
    },
    open: release,
    held: () => held,
  };
}
