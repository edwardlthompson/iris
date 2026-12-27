import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { paceForNext } from "../www/speech-pace.js";

const botVoice = readFileSync(new URL("../www/bot-voice.js", import.meta.url), "utf8");

/**
 * Dec 2026: with Keep up with text on, the Live view's voice stayed at 1x while the text ran ahead. The queue worked out the
 * rate after it had taken the line off, so one long paragraph (the usual shape of an agent message) was counted as nothing
 * waiting and spoken at 1x however far behind the text it was.
 *
 * Since the keep-up speed became a fixed 32 characters a second (read aloud, Keep up), the queue no longer sets a rate from
 * the backlog; paceForNext is kept as a pure helper. What must still hold is that the queue decides a line's pace before it
 * takes the line off the front, so the line is counted, and the pace is decided from the keep-up flag.
 */
describe("keep up with text speeds the voice up for the line being spoken", () => {
  it("counts the line about to be spoken, so one long paragraph gets the catch-up rate", () => {
    expect(paceForNext(["x".repeat(600)], true)).toBe(3.0);
    expect(paceForNext(["x".repeat(300)], true)).toBe(2.0);
  });

  it("counts the lines waiting behind the one being spoken", () => {
    expect(paceForNext(["x".repeat(300), "y".repeat(300)], true)).toBe(3.0);
  });

  it("speaks at 1x when Keep up with text is off, whatever is waiting", () => {
    expect(paceForNext(["x".repeat(900)], false)).toBe(1.0);
    expect(paceForNext([], true)).toBe(1.0);
  });

  it("the queue decides a line's pace before it takes the line off the front, so that line is counted", () => {
    const pace = botVoice.indexOf("const pacedNow = keepUp();");
    const take = botVoice.indexOf("const line = waiting.shift();");
    expect(pace).toBeGreaterThan(-1);
    expect(pace).toBeLessThan(take);
  });
});
