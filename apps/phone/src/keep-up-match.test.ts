import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpeechQueue, stopSpeaking } from "../www/bot-voice.js";
import {
  DEVICE_MS_PER_CHAR,
  deviceRate,
  displayMs,
  fitRate,
  learnMsPerChar,
  MAX_CATCH_UP_SHARE,
  paceTargetMs,
  wavDurationMs,
} from "../www/speech-pace.js";
import { KEEP_UP_CPS, LINE_PAUSE_MS, REVEAL_CPS } from "../www/stream-reveal.js";

/**
 * Keep up with text, with the smooth reveal on: each line's speech takes the time the Live view takes to reveal it, so the
 * voice and the text move at the same speed. Measured on the Live view: the text reveals at 34 characters a second with a
 * 220 ms pause after each line, and the voice at 1x spoke about 16 characters a second, so it was about half the text's speed.
 */

const URL_SPEECH = "http://127.0.0.1:8880/v1/audio/speech";
/** One line of 66 characters: revealed in 66 / 34 s, plus the pause after it. */
const LINE_A = "x".repeat(66);
const LINE_B = "y".repeat(66);

/** A 24 kHz, 16-bit mono WAV that lasts `ms` milliseconds: the format the Kokoro server sends. */
function wavBytes(ms: number, rate = 24000): Uint8Array {
  const samples = Math.round((rate * ms) / 1000);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const put = (at: number, text: string) =>
    [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  put(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  put(36, "data");
  view.setUint32(40, samples * 2, true);
  return bytes;
}

type Request = {
  body: Record<string, unknown>;
  resolve: (res: Response) => void;
};

function neuralSettings() {
  globalThis.localStorage = {
    getItem: (k: string) =>
      k === "iris.ttsSettings"
        ? JSON.stringify({ quality: "neural", url: URL_SPEECH, neuralVoice: "af_heart" })
        : null,
    setItem: () => undefined,
  } as unknown as Storage;
}

/** A server that answers only when the test says so. */
function fakeServer() {
  const requests: Request[] = [];
  globalThis.fetch = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise((resolve) => {
        requests.push({ body: JSON.parse(String(init.body)), resolve: (res) => resolve(res) });
      }),
  ) as unknown as typeof fetch;
  return requests;
}

function clip(bytes: Uint8Array): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    blob: async () => new Blob([bytes]),
  } as unknown as Response;
}

/** Audio elements the test can end by hand. Each records the playback rate it was given when it started. */
function fakeAudio() {
  const plays: { rate: number; end: () => void }[] = [];
  let n = 0;
  URL.createObjectURL = () => `blob:clip-${(n += 1)}`;
  URL.revokeObjectURL = () => undefined;
  class FakeAudio {
    playbackRate = 1;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public src: string) {}
    play() {
      plays.push({ rate: this.playbackRate, end: () => this.onended?.() });
      return Promise.resolve();
    }
    pause() {}
  }
  globalThis.Audio = FakeAudio as unknown as typeof Audio;
  return plays;
}

/** Lets the promise chains (the request, the clip's bytes, the start of playback) run to the end. */
async function settle() {
  for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0));
}

/** A device voice the test can end by hand. Each records the rate it was given. */
function fakeDeviceVoice() {
  const rates: number[] = [];
  const ends: Array<() => void> = [];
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
      rates.push(utt.rate);
      ends.push(() => utt.onend?.());
    },
  };
  return { rates, endNext: () => ends.shift()?.() };
}

afterEach(() => {
  stopSpeaking();
  delete (globalThis as { localStorage?: unknown }).localStorage;
  delete (globalThis as { fetch?: unknown }).fetch;
  delete (globalThis as { Audio?: unknown }).Audio;
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis;
  delete (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
  vi.useRealTimers();
});

describe("the Live view's reveal, which the voice is paced to", () => {
  it("reveals the text at 34 characters a second", () => {
    expect(REVEAL_CPS).toBe(34);
  });

  it("takes a line's characters at that speed, then the pause after the line", () => {
    expect(displayMs("x".repeat(34))).toBe(1000 + LINE_PAUSE_MS);
    expect(displayMs("")).toBe(LINE_PAUSE_MS);
  });
});

describe("paceTargetMs: a line takes its display time, less when the voice is late", () => {
  it("takes the display time with no deadline", () => {
    expect(paceTargetMs({ lineMs: 1000 })).toBe(1000);
  });

  it("takes the display time when the voice is early against the deadline", () => {
    expect(paceTargetMs({ lineMs: 1000, deadline: 5000, now: 1000 })).toBe(1000);
  });

  it("finishes by the deadline when the voice is a little late", () => {
    expect(paceTargetMs({ lineMs: 1000, deadline: 1900, now: 1000 })).toBe(900);
  });

  it("shortens a line by at most a fifth, however late the voice is", () => {
    expect(paceTargetMs({ lineMs: 1000, deadline: 1000, now: 5000 })).toBe(
      1000 * (1 - MAX_CATCH_UP_SHARE),
    );
  });
});

describe("rates and measurements", () => {
  it("fits a clip to the time it must last", () => {
    expect(fitRate(3000, 2161)).toBe(1.39);
    expect(fitRate(2000, 1000)).toBe(2);
  });

  it("keeps a fitted rate inside the range any voice is asked for", () => {
    expect(fitRate(100, 1000)).toBe(0.5);
    expect(fitRate(10_000, 1000)).toBe(4);
  });

  it("gives a device voice the rate that makes its line take the display time", () => {
    expect(deviceRate(66, displayMs(LINE_A), DEVICE_MS_PER_CHAR)).toBeCloseTo(2.04, 2);
  });

  it("learns a device voice's ms per character from a line it spoke, and ignores a reading outside the plausible range", () => {
    // 2000 ms at 2x for 60 characters is 66.7 ms a character at 1x, the same as the starting figure.
    expect(learnMsPerChar(DEVICE_MS_PER_CHAR, 2000, 2, 60)).toBeCloseTo(DEVICE_MS_PER_CHAR, 1);
    // 5000 ms for 10 characters is 500 ms a character: not a voice speaking, so it is ignored.
    expect(learnMsPerChar(DEVICE_MS_PER_CHAR, 5000, 1, 10)).toBe(DEVICE_MS_PER_CHAR);
  });

  it("reads a WAV clip's length from its header", () => {
    expect(wavDurationMs(wavBytes(1000).buffer)).toBe(1000);
    expect(wavDurationMs(new Uint8Array(10).buffer)).toBeNull();
  });

  it("counts only the bytes present when the data chunk claims more (a streamed header)", () => {
    const bytes = wavBytes(1000);
    new DataView(bytes.buffer).setUint32(40, 0xffffffff, true);
    expect(wavDurationMs(bytes.buffer)).toBe(1000);
  });
});

describe("keep-up pacing on the neural voice", () => {
  it("fits a line's clip to its display time, asking the server for its fastest voice", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();
    const now = { t: 0 };
    const queue = createSpeechQueue({ catchUp: () => true, smooth: () => true, now: () => now.t });

    queue.add(LINE_A);
    await settle();
    expect(requests[0]?.body.speed).toBe(1.5);

    requests[0]?.resolve(clip(wavBytes(3000)));
    await settle();
    // 3 s of speech for a line the text takes 2.28 s to type at keep-up speed (32 characters a second): 1.31x.
    expect(plays[0]?.rate).toBeCloseTo(fitRate(3000, displayMs(LINE_A, KEEP_UP_CPS)), 2);
  });

  it("does not hurry a line whose clip came late: the typing waits for the voice, so the line keeps its whole keep-up time", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();
    const now = { t: 0 };
    const queue = createSpeechQueue({ catchUp: () => true, smooth: () => true, now: () => now.t });

    queue.add(LINE_A);
    await settle();
    // The clip is ready a full second after the line was sent.
    now.t = 1000;
    requests[0]?.resolve(clip(wavBytes(3000)));
    await settle();
    // The Live view starts typing with this clip, so the line keeps its whole keep-up time (2283 ms): 3000 / 2283.
    expect(plays[0]?.rate).toBeCloseTo(fitRate(3000, displayMs(LINE_A, KEEP_UP_CPS)), 2);
  });

  it("plays at 1x when keep-up is off, whatever the text does", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();
    const queue = createSpeechQueue({ catchUp: () => false, smooth: () => true });

    queue.add(LINE_A);
    await settle();
    requests[0]?.resolve(clip(wavBytes(3000)));
    await settle();
    expect(plays[0]?.rate).toBe(1);
  });
});

describe("keep-up pacing on a device voice", () => {
  it("paces the first line from the device voice's starting speed, at keep-up's 32 characters a second", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const voice = fakeDeviceVoice();
    const queue = createSpeechQueue({
      catchUp: () => true,
      smooth: () => true,
      now: () => Date.now(),
    });

    queue.add(LINE_A);
    expect(voice.rates[0]).toBeCloseTo(
      deviceRate(LINE_A.length, displayMs(LINE_A, KEEP_UP_CPS), DEVICE_MS_PER_CHAR),
      2,
    );
  });

  it("learns the device voice's speed from a line that ran over its time, so the next line is faster", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const voice = fakeDeviceVoice();
    const queue = createSpeechQueue({
      catchUp: () => true,
      smooth: () => true,
      now: () => Date.now(),
    });

    queue.add(LINE_A);
    // The voice took 2.6 s for a line the text reveals in 2.16 s, so it is slower than the starting figure.
    vi.setSystemTime(2600);
    voice.endNext();
    queue.add(LINE_B);
    expect(voice.rates[1]).toBeGreaterThan(voice.rates[0] ?? 0);
  });

  it("shortens a line the device voice reached late, against the Live view's deadline", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const voice = fakeDeviceVoice();
    const queue = createSpeechQueue({
      catchUp: () => true,
      smooth: () => true,
      now: () => Date.now(),
    });

    // Two lines arrive together: the second is revealed after the first, so its deadline is 2161 ms later.
    queue.add(LINE_A);
    queue.add(LINE_B);
    // The first line ran 0.3 s long, so the second starts late against its deadline and must finish sooner.
    vi.setSystemTime(2500);
    voice.endNext();
    const learned = learnMsPerChar(DEVICE_MS_PER_CHAR, 2500, voice.rates[0] ?? 1, LINE_A.length);
    // Without the deadline the second line would take its display time at the learned speed; the deadline makes it faster.
    expect(voice.rates[1]).toBeGreaterThan(
      deviceRate(LINE_B.length, displayMs(LINE_B, KEEP_UP_CPS), learned),
    );
  });

  it("reads at the keep-up pace when the smooth reveal is off: the backlog no longer sets the rate", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const voice = fakeDeviceVoice();
    const queue = createSpeechQueue({
      catchUp: () => true,
      smooth: () => false,
      now: () => Date.now(),
    });

    queue.add(LINE_A);
    // Keep up reads at 32 characters a second with or without the typing: 66 characters take their keep-up display time.
    expect(voice.rates[0]).toBeCloseTo(
      deviceRate(LINE_A.length, displayMs(LINE_A, KEEP_UP_CPS), DEVICE_MS_PER_CHAR),
      2,
    );
  });
});
