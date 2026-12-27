import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpeechQueue, stopSpeaking } from "../www/bot-voice.js";
import {
  DEVICE_MS_PER_CHAR,
  deviceRate,
  displayMs,
  pieceDisplayMs,
  speechPieces,
} from "../www/speech-pace.js";
import { advanceReveal, KEEP_UP_CPS, REVEAL_CPS, revealCpsFor } from "../www/stream-reveal.js";

/**
 * Keep up reads and types at 32 characters a second, so the voice and the text move together. Normal reading keeps the
 * steady 34 a second typing, and the voice at its own speed. The Live view starts typing when a reply's first line starts.
 */

const LINE = "z".repeat(320);

type Utt = { rate: number; onstart: (() => void) | null; onend: (() => void) | null };

function typedAfter(text: string, ms: number, cps: number) {
  let state = { shown: 0, pause: 0, carry: 0 };
  for (let t = 0; t < ms; t += 16) state = advanceReveal(state, text, 16, cps);
  return state.shown;
}

/** A device voice the test drives by hand: each utterance records its rate, and the test starts and ends it. */
function fakeDeviceVoice() {
  const utts: Utt[] = [];
  (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = class {
    rate = 1.0;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public text: string) {}
  };
  (globalThis as Record<string, unknown>).speechSynthesis = {
    cancel: vi.fn(),
    getVoices: () => [],
    speak: (utt: Utt) => {
      utts.push(utt);
    },
  };
  return utts;
}

afterEach(() => {
  stopSpeaking();
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis;
  delete (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
});

describe("keep-up speed is 32 characters a second", () => {
  it("is 32 for keep-up and stays 34 for normal reading", () => {
    expect(KEEP_UP_CPS).toBe(32);
    expect(REVEAL_CPS).toBe(34);
    expect(revealCpsFor(true)).toBe(32);
    expect(revealCpsFor(false)).toBe(34);
  });

  it("types about 32 characters in a second at keep-up speed", () => {
    const shown = typedAfter("x".repeat(400), 1000, KEEP_UP_CPS);
    expect(shown).toBeGreaterThanOrEqual(KEEP_UP_CPS - 2);
    expect(shown).toBeLessThanOrEqual(KEEP_UP_CPS + 2);
  });

  it("gives a 320-character line 10 seconds at keep-up speed, plus the pause after it", () => {
    expect(displayMs(LINE, KEEP_UP_CPS)).toBe(10_000 + 220);
    expect(displayMs(LINE)).toBe(Math.round((320 * 1000) / REVEAL_CPS) + 220);
  });

  it("shares a keep-up line's display time between its pieces without losing any", () => {
    const line =
      "The first sentence runs on for a while so it is cut. The second follows and is also quite long indeed. Third ends it.";
    const spans = pieceDisplayMs(speechPieces(line), KEEP_UP_CPS);
    expect(spans.reduce((a, b) => a + b, 0)).toBe(displayMs(line, KEEP_UP_CPS));
  });

  it("reads a keep-up line in its display time at 32 characters a second, with the smooth reveal on", () => {
    const utts = fakeDeviceVoice();
    const queue = createSpeechQueue({ catchUp: () => true, smooth: () => true, now: () => 0 });
    queue.add(LINE);
    expect(utts).toHaveLength(1);
    expect(utts[0].rate).toBeCloseTo(
      deviceRate(LINE.length, displayMs(LINE, KEEP_UP_CPS), DEVICE_MS_PER_CHAR),
      2,
    );
  });

  it("reads at the keep-up pace with the smooth reveal off too: keep-up does not need the typing", () => {
    const utts = fakeDeviceVoice();
    const queue = createSpeechQueue({ catchUp: () => true, smooth: () => false, now: () => 0 });
    queue.add(LINE);
    expect(utts[0].rate).toBeCloseTo(
      deviceRate(LINE.length, displayMs(LINE, KEEP_UP_CPS), DEVICE_MS_PER_CHAR),
      2,
    );
  });

  it("reads at 1x when keep-up is off", () => {
    const utts = fakeDeviceVoice();
    const queue = createSpeechQueue({ catchUp: () => false, smooth: () => true, now: () => 0 });
    queue.add(LINE);
    expect(utts[0].rate).toBe(1);
  });
});

describe("the Live view starts typing with a reply's first line", () => {
  it("reports the first start of a run once, then not again until the queue has drained", () => {
    const utts = fakeDeviceVoice();
    let ready = 0;
    const queue = createSpeechQueue({
      catchUp: () => false,
      smooth: () => false,
      onReady: () => (ready += 1),
    });

    queue.add("First line.");
    expect(queue.awaitingFirst()).toBe(true);
    utts[0].onstart?.();
    expect(queue.awaitingFirst()).toBe(false);
    expect(ready).toBe(1);

    queue.add("Second line.");
    expect(queue.awaitingFirst()).toBe(false);
    utts[0].onend?.();
    expect(utts).toHaveLength(2);
    utts[1].onstart?.();
    expect(ready).toBe(1);
    utts[1].onend?.();

    queue.add("Next reply.");
    expect(queue.awaitingFirst()).toBe(true);
    expect(utts).toHaveLength(3);
    utts[2].onstart?.();
    expect(ready).toBe(2);
  });

  it("counts a line that ends without a start as started, so the text is never held for good", () => {
    const utts = fakeDeviceVoice();
    let ready = 0;
    const queue = createSpeechQueue({
      catchUp: () => false,
      smooth: () => false,
      onReady: () => (ready += 1),
    });
    queue.add("Quiet line.");
    utts[0].onend?.();
    expect(ready).toBe(1);
    expect(queue.awaitingFirst()).toBe(false);
  });
});
