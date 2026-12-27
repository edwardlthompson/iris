import { afterEach, describe, expect, it, vi } from "vitest";
import {
  catchUpRate,
  DEVICE_MS_PER_CHAR,
  deviceRate,
  displayMs,
  SKIP_AHEAD_LINE,
  trimBacklog,
} from "../www/speech-pace.js";
import { KEEP_UP_CPS } from "../www/stream-reveal.js";
import { createSpeechQueue, speakText, stopSpeaking } from "../www/bot-voice.js";
import { speechPanelHtml } from "../www/live-speech.js";
import { readTtsSettings } from "../www/tts-voices.js";

afterEach(() => {
  stopSpeaking();
  delete (globalThis as Record<string, unknown>).Capacitor;
  delete (globalThis as Record<string, unknown>).localStorage;
  delete (globalThis as Record<string, unknown>).speechSynthesis;
  delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
  delete (globalThis as Record<string, unknown>).fetch;
  delete (globalThis as Record<string, unknown>).Audio;
});

describe("speech-pace (#110)", () => {
  it("computes linear catch-up rate from 1.0x (empty) to 3.0x at 600 waiting chars", () => {
    expect(catchUpRate(0)).toBe(1.0);
    expect(catchUpRate(-50)).toBe(1.0);
    expect(catchUpRate(300)).toBe(2.0);
    expect(catchUpRate(600)).toBe(3.0);
    expect(catchUpRate(1_800)).toBe(3.0);
  });

  it("trims waiting lines over ~1,200 chars and inserts a single 'Skipping ahead.' line", () => {
    const short = ["First line.", "Second line."];
    expect(trimBacklog(short, 1_200)).toEqual(short);

    const longLines = Array.from(
      { length: 12 },
      (_, idx) => `Line ${idx + 1}: ${"word ".repeat(30)}`,
    );
    const trimmed = trimBacklog(longLines, 1_200);
    expect(trimmed[0]).toBe(SKIP_AHEAD_LINE);
    expect(trimmed.length).toBeLessThan(longLines.length);
    expect(trimmed.at(-1)).toBe(longLines.at(-1));
  });

  it("renders the reading speed choice (Normal speed, or Keep up at 32 characters a second) while read aloud is on, on desktop and Android", () => {
    const settings = readTtsSettings();
    const webOff = speechPanelHtml({ on: true, catchUp: false, settings, native: false });
    expect(webOff).toContain('value="normal" data-le-tts-pace checked');
    expect(webOff).toContain('value="keepup" data-le-tts-pace>');
    expect(webOff).toContain("Keep up · 32 characters a second");
    expect(webOff).toContain("It may sound rushed.");

    const nativeOn = speechPanelHtml({ on: true, catchUp: true, settings, native: true });
    expect(nativeOn).toContain('value="keepup" data-le-tts-pace checked');
  });

  it("honors speech rate across browser speechSynthesis, Android native plugin, and neural speech", async () => {
    const spokenRates: number[] = [];
    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = class {
      rate = 1.0;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    };
    (globalThis as Record<string, unknown>).speechSynthesis = {
      cancel: vi.fn(),
      getVoices: () => [],
      speak: (utt: { rate: number; onend?: (() => void) | null }) => {
        spokenRates.push(utt.rate);
        utt.onend?.();
      },
    };

    speakText("Normal chat read-aloud stays 1x.");
    speakText("Catch-up Live narration speeds up.", { rate: 2.4 });
    expect(spokenRates).toEqual([1.0, 2.4]);

    // Android native plugin receives rate when > 1x and omits it at 1x
    delete (globalThis as Record<string, unknown>).speechSynthesis;
    const nativeSpeakSpy = vi.fn(() => Promise.resolve({}));
    (globalThis as Record<string, unknown>).Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        IrisLink: { speak: nativeSpeakSpy, stopSpeaking: vi.fn(() => Promise.resolve()) },
      },
    };
    speakText("Fast native line.", { rate: 2.5 });
    await new Promise((r) => setTimeout(r, 0));
    expect(nativeSpeakSpy).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Fast native line.", rate: 2.5 }),
    );

    // Neural speech sends speed in JSON and falls back to playbackRate when server rejects speed
    delete (globalThis as Record<string, unknown>).Capacitor;
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) =>
        k === "iris.ttsSettings"
          ? JSON.stringify({
              quality: "neural",
              url: "http://127.0.0.1:8880/v1/audio/speech",
              neuralVoice: "af_heart",
            })
          : null,
      setItem: () => undefined,
    };
    const postedBodies: Record<string, unknown>[] = [];
    let callCount = 0;
    (globalThis as Record<string, unknown>).fetch = vi.fn(
      async (_url: string, init: RequestInit) => {
        callCount += 1;
        postedBodies.push(JSON.parse(String(init.body)));
        if (callCount === 1) return { ok: false, status: 422 } as unknown as Response;
        return { ok: true, status: 200, blob: async () => ({}) } as unknown as Response;
      },
    );
    let observedPlaybackRate = 1.0;
    (globalThis as Record<string, unknown>).Audio = class {
      playbackRate = 1.0;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play() {
        observedPlaybackRate = this.playbackRate;
        queueMicrotask(() => this.onended?.());
        return Promise.resolve();
      }
      pause() {}
    };
    URL.createObjectURL = () => "blob:pace";
    URL.revokeObjectURL = () => undefined;

    speakText("Neural line with catch-up.", { rate: 2.2 });
    await new Promise((r) => setTimeout(r, 10));
    // The server speeds speech up to 1.5x only (voice_server.py clamps it), so the first request asks for 1.5 and the
    // rest of 2.2 is played on the audio element. Before, the request asked for 2.2, the server clamped it, and the
    // line played at 1.5x while keep-up expected 2.2x.
    expect(postedBodies[0]?.speed).toBe(1.5);
    expect(postedBodies[1]?.speed).toBeUndefined();
    expect(observedPlaybackRate).toBe(2.2);
  });

  it("ramps createSpeechQueue rate when catchUp() is true and stays 1.0x when catchUp() is false", () => {
    const queueRates: number[] = [];
    const queuePending: Array<() => void> = [];
    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = class {
      rate = 1.0;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    };
    (globalThis as Record<string, unknown>).speechSynthesis = {
      cancel: vi.fn(),
      getVoices: () => [],
      speak: (utt: { rate: number; onend?: (() => void) | null }) => {
        queueRates.push(utt.rate);
        queuePending.push(() => utt.onend?.());
      },
    };

    let enabled = true;
    const q = createSpeechQueue({ catchUp: () => enabled });
    const first = "First line starts immediately while queue is empty.";
    q.add(first);
    q.add("x".repeat(300));
    // Keep up reads each line at 32 characters a second, whatever is waiting: the first line takes its keep-up time.
    expect(queueRates[0]).toBeCloseTo(
      deviceRate(first.length, displayMs(first, KEEP_UP_CPS), DEVICE_MS_PER_CHAR),
      2,
    );
    // Add another 300 chars before finishing the first line: two lines wait, and the backlog no longer raises the rate.
    q.add("y".repeat(300));
    queuePending.shift()?.();
    expect(queueRates[1]).toBeCloseTo(
      deviceRate(300, displayMs("x".repeat(300), KEEP_UP_CPS), DEVICE_MS_PER_CHAR),
      2,
    );

    // Disable catchUp -> rate returns to 1.0x
    enabled = false;
    queuePending.shift()?.();
    expect(queueRates[2]).toBe(1.0);
  });
});
