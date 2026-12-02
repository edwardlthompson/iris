import { describe, expect, it } from "vitest";
import { LINE_PAUSE_MS, REVEAL_CPS, advanceReveal, isRevealing } from "../www/stream-reveal.js";

const start = { shown: 0, pause: 0, carry: 0 };

/** Runs the reveal in 16ms frames for `ms` and returns the state. */
function run(text: string, ms: number, state = start) {
  let s = state;
  for (let t = 0; t < ms; t += 16) s = advanceReveal(s, text, 16);
  return s;
}

describe("stream reveal pace", () => {
  it("types at the steady resting pace", () => {
    // About one second types out at close to the resting pace.
    const after = run("x".repeat(400), 1000);
    expect(after.shown).toBeGreaterThanOrEqual(REVEAL_CPS - 2);
    expect(after.shown).toBeLessThanOrEqual(REVEAL_CPS + 2);
  });

  it("keeps the same pace however much text is waiting, with no catch-up", () => {
    // The pace used to rise with the backlog, so a long queue typed several times faster than a short one.
    const little = run("x".repeat(40), 1000).shown;
    const lots = run("x".repeat(4000), 1000).shown;
    expect(lots).toBe(little);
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
    expect(stalled.shown).toBeLessThanOrEqual(Math.ceil((REVEAL_CPS * 100) / 1000));
  });

  it("reports whether text is still to come", () => {
    expect(isRevealing(2, "abc")).toBe(true);
    expect(isRevealing(3, "abc")).toBe(false);
  });
});
