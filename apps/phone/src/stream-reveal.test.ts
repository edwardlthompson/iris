import { describe, expect, it } from "vitest";
import {
  CATCH_UP_CHARS,
  LINE_PAUSE_MS,
  REVEAL_CPS,
  advanceReveal,
  isRevealing,
  revealSpeed,
} from "../www/stream-reveal.js";

const start = { shown: 0, pause: 0, carry: 0 };

/** Runs the reveal in 16ms frames for `ms` and returns the characters on screen. */
function run(text: string, ms: number, state = start) {
  let s = state;
  for (let t = 0; t < ms; t += 16) s = advanceReveal(s, text, 16);
  return s;
}

describe("stream reveal pace", () => {
  it("types at a little faster than a person reads when nothing is waiting", () => {
    expect(revealSpeed(0)).toBe(REVEAL_CPS);
    // A short text, so little is waiting: about one second types out at close to the resting pace.
    const after = run("x".repeat(40), 1000);
    expect(after.shown).toBeGreaterThanOrEqual(REVEAL_CPS - 6);
    expect(after.shown).toBeLessThanOrEqual(REVEAL_CPS + 6);
  });

  it("speeds up when text piles up unseen, but never past the top speed", () => {
    expect(revealSpeed(CATCH_UP_CHARS)).toBeGreaterThan(REVEAL_CPS);
    expect(revealSpeed(10 * CATCH_UP_CHARS)).toBe(REVEAL_CPS * 8);
  });

  it("pauses after a finished line, then carries on with the next", () => {
    const text = "one\ntwo";
    // Reach the newline: the reveal stops there for the line pause.
    const atNewline = run(text, 1000, start);
    expect(atNewline.shown).toBe(text.length);
    const line = run("one\ntwo", 100, start);
    expect(line.shown).toBeLessThan(text.length);
    const paused = advanceReveal({ shown: 4, pause: LINE_PAUSE_MS, carry: 0 }, text, 16);
    expect(paused.shown).toBe(4);
    expect(paused.pause).toBe(LINE_PAUSE_MS - 16);
  });

  it("never shows more than the text it has, and clears its carry once done", () => {
    const done = advanceReveal({ shown: 0, pause: 0, carry: 0.9 }, "ab", 5000);
    expect(done.shown).toBe(2);
    expect(done.carry).toBe(0);
  });

  it("caps a stalled frame so a background tab does not jump the text ahead", () => {
    const stalled = advanceReveal(start, "x".repeat(1000), 60_000);
    expect(stalled.shown).toBeLessThanOrEqual(Math.ceil((REVEAL_CPS * 8 * 100) / 1000));
  });

  it("reports whether text is still to come", () => {
    expect(isRevealing(2, "abc")).toBe(true);
    expect(isRevealing(3, "abc")).toBe(false);
  });
});
