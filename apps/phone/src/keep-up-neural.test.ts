import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpeechQueue, speakText, stopSpeaking } from "../www/bot-voice.js";
import {
  clientRateFor,
  fitRate,
  NEURAL_SERVER_SPEED_MAX,
  pieceDisplayMs,
  speechPieces,
  splitNeuralRate,
} from "../www/speech-pace.js";
import { KEEP_UP_CPS } from "../www/stream-reveal.js";

const URL_SPEECH = "http://127.0.0.1:8880/v1/audio/speech";
const LINE_A = "The first line of the reply, long enough that it takes a while to say aloud.";
const LINE_B = "The second line of the reply, which should be asked for while the first one plays.";

/**
 * Measured on the Live view with Keep up with text on: every line waited for its clip (about 1.2 s of synthesis) after the
 * line before it ended, and the server clamps speed to 1.5x while keep-up asks for up to 3x, so the audio fell 26 s behind
 * a 10-line run. These tests pin the two fixes: the rate beyond the server's limit goes to the playback rate, and the next
 * line is asked for while the current one plays.
 */

type Request = {
  body: Record<string, unknown>;
  resolve: (res: Response) => void;
  aborted: () => boolean;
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

/** A server that answers only when the test says so. An abort rejects the request, as a real fetch does. */
function fakeServer() {
  const requests: Request[] = [];
  globalThis.fetch = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise((resolve, reject) => {
        const signal = init.signal ?? undefined;
        requests.push({
          body: JSON.parse(String(init.body)),
          resolve: (res) => resolve(res),
          aborted: () => Boolean(signal?.aborted),
        });
        signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }),
  ) as unknown as typeof fetch;
  return requests;
}

/** A 24 kHz, 16-bit mono WAV lasting `ms` milliseconds, the format the Kokoro server sends. Its header gives the length. */
function wavClip(ms: number): Response {
  const rate = 24000;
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
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    blob: async () => new Blob([bytes]),
  } as unknown as Response;
}

function clip(speedIgnored = false): Response {
  return {
    ok: true,
    status: 200,
    headers: {
      get: (name: string) => (speedIgnored && name === "x-speech-speed-ignored" ? "true" : null),
    },
    blob: async () => new Blob(["wav"]),
  } as unknown as Response;
}

/** Audio elements the test can end by hand, so the order of playback is the test's to choose. */
function fakeAudio() {
  const plays: { src: string; rate: number; end: () => void }[] = [];
  let n = 0;
  URL.createObjectURL = () => `blob:clip-${(n += 1)}`;
  URL.revokeObjectURL = () => undefined;
  class FakeAudio {
    playbackRate = 1;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public src: string) {}
    play() {
      plays.push({ src: this.src, rate: this.playbackRate, end: () => this.onended?.() });
      return Promise.resolve();
    }
    pause() {}
  }
  globalThis.Audio = FakeAudio as unknown as typeof Audio;
  return plays;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  stopSpeaking();
  delete (globalThis as { localStorage?: unknown }).localStorage;
  delete (globalThis as { fetch?: unknown }).fetch;
  delete (globalThis as { Audio?: unknown }).Audio;
});

describe("splitNeuralRate sends the server what it can speed up and leaves the rest to the playback rate", () => {
  it("keeps a rate inside the server's range on the server", () => {
    expect(splitNeuralRate(1)).toEqual({ serverSpeed: 1, clientRate: 1 });
    expect(splitNeuralRate(1.2)).toEqual({ serverSpeed: 1.2, clientRate: 1 });
    expect(splitNeuralRate(NEURAL_SERVER_SPEED_MAX)).toEqual({ serverSpeed: 1.5, clientRate: 1 });
  });

  it("sends the server its 1.5x and the playback rate the rest", () => {
    expect(splitNeuralRate(2.2)).toEqual({ serverSpeed: 1.5, clientRate: 1.47 });
    expect(splitNeuralRate(3)).toEqual({ serverSpeed: 1.5, clientRate: 2 });
  });

  it("multiplies back to the wanted rate", () => {
    for (const rate of [0.5, 0.8, 1.3, 1.7, 2.2, 2.6, 3]) {
      const { serverSpeed, clientRate } = splitNeuralRate(rate);
      expect(Math.abs(serverSpeed * clientRate - rate)).toBeLessThan(0.02);
    }
  });
});

describe("clientRateFor works out the playback rate from the speed the clip really has", () => {
  it("adds only the rest of the wanted rate to what the server applied", () => {
    expect(clientRateFor(2.2, 1.5)).toBe(1.47);
    expect(clientRateFor(3, 1.5)).toBe(2);
  });

  it("gives the whole rate to the element when the server applied no speed", () => {
    expect(clientRateFor(2.2, 1)).toBe(2.2);
  });

  it("treats a missing or invalid applied speed as 1x", () => {
    expect(clientRateFor(2, undefined)).toBe(2);
    expect(clientRateFor(2, 0)).toBe(2);
  });
});

describe("Keep up with text on the neural voice", () => {
  it("asks the server for a rate above its limit as 1.5x, and plays the rest on the audio element", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();

    speakText(LINE_A, { rate: 2.2 });
    await flush();
    expect(requests[0]?.body.speed).toBe(1.5);

    requests[0]?.resolve(clip());
    await flush();
    expect(plays[0]?.rate).toBe(1.47);
  });

  it("gives the whole rate to the audio element when the server reports it ignored the speed", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();

    speakText(LINE_A, { rate: 2.2 });
    await flush();
    requests[0]?.resolve(clip(true));
    await flush();
    expect(plays[0]?.rate).toBe(2.2);
  });

  it("asks for the next line while the current one is still playing, so it is ready when that one ends", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();
    const queue = createSpeechQueue({ catchUp: () => true });

    queue.add(LINE_A);
    queue.add(LINE_B);
    await flush();
    expect(requests.map((r) => r.body.input)).toEqual([LINE_A, LINE_B]);

    requests[0]?.resolve(clip());
    requests[1]?.resolve(clip());
    await flush();
    expect(plays.length).toBe(1);

    plays[0]?.end();
    await flush();
    expect(requests.length).toBe(2);
    expect(plays.length).toBe(2);
  });

  it("plays a line asked for ahead at the rate its turn calls for, not the rate it had when it was asked for", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();
    const queue = createSpeechQueue({ catchUp: () => true });
    const long = (n: number) => `Line ${n}. ${"word ".repeat(60)}`;

    queue.add(LINE_A);
    queue.add(long(1));
    await flush();
    // Two more lines arrive while the first one plays, so when the prefetched line's turn comes, three lines wait.
    queue.add(long(2));
    queue.add(long(3));
    requests[0]?.resolve(clip());
    requests[1]?.resolve(wavClip(1000));
    await flush();
    plays[0]?.end();
    await flush();

    // The line after the prefetched one is asked for while that one plays, so three requests have been made by now.
    expect(requests.length).toBe(3);
    // The prefetched piece plays at the rate its turn calls for: its 1 s clip fitted to its keep-up time, which is the first
    // piece's share of the line's display time. It is not the rate it had when it was asked for.
    expect(plays[1]?.rate).toBeCloseTo(
      fitRate(1000, pieceDisplayMs(speechPieces(long(1)), KEEP_UP_CPS)[0]),
      2,
    );
  });

  it("drops a line it asked for ahead when the queue is cleared, so it never plays", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();
    const queue = createSpeechQueue({ catchUp: () => true });

    queue.add(LINE_A);
    queue.add(LINE_B);
    await flush();
    queue.clear();
    expect(requests[1]?.aborted()).toBe(true);

    requests[0]?.resolve(clip());
    requests[1]?.resolve(clip());
    await flush();
    expect(plays.length).toBe(0);
  });
});
