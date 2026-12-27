import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpeechQueue, stopSpeaking } from "../www/bot-voice.js";
import { displayMs, pieceDisplayMs, speechPieces } from "../www/speech-pace.js";

/**
 * Measured on the PWA in Firefox with Keep up with text on: the neural voice asked for a whole line at once, and that
 * clip took about 1.4 s to make, so the first line began 2.6 s after its text and ended 1.8 s late. Cutting a line into
 * its sentences lets the first sentence's clip arrive in a fraction of that, while each piece still takes its share of
 * the line's display time, so the voice finishes each line when the text does.
 */

const URL_SPEECH = "http://127.0.0.1:8880/v1/audio/speech";
const FIRST = "The first sentence of this reply is long enough to make its own clip for the voice.";
const SECOND =
  "The second sentence follows right after it, so it is asked for while the first one plays.";

describe("speechPieces cuts a line into the sentences one clip is made for", () => {
  it("keeps each sentence whole, with its punctuation", () => {
    expect(speechPieces(`${FIRST} ${SECOND}`).map((p) => p.text)).toEqual([FIRST, SECOND]);
  });

  it("joins a very short sentence into its neighbour rather than asking for a clip of a few letters", () => {
    expect(
      speechPieces("Yes. Okay then, here is the rest of the answer in full.").map((p) => p.text),
    ).toEqual(["Yes. Okay then, here is the rest of the answer in full."]);
  });

  it("cuts a long run-on sentence at a space, every piece at most 90 characters", () => {
    const runOn = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ");
    const pieces = speechPieces(runOn).map((p) => p.text);
    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(90);
    expect(pieces.join(" ")).toBe(runOn);
  });

  it("keeps a short line as one piece", () => {
    expect(speechPieces("Just one short line.").map((p) => p.text)).toEqual([
      "Just one short line.",
    ]);
  });

  it("normalises spacing so the pieces join back to the same words", () => {
    expect(
      speechPieces(`  ${FIRST}\n\n${SECOND}  `)
        .map((p) => p.text)
        .join(" "),
    ).toBe(`${FIRST} ${SECOND}`);
  });
});

describe("pieceDisplayMs gives each piece its share of the line's display time", () => {
  it("adds up to the display time of the whole line", () => {
    const line = `${FIRST} ${SECOND}`;
    const spans = pieceDisplayMs(speechPieces(line));
    expect(spans.reduce((a, b) => a + b, 0)).toBe(displayMs(line));
  });

  it("gives the line pause only to the last piece", () => {
    const pieces = speechPieces(`${FIRST} ${SECOND}`);
    const spans = pieceDisplayMs(pieces);
    expect(spans[0]).toBe(Math.round((pieces[0].chars * 1000) / 34));
    const through = Math.round(((pieces[0].chars + pieces[1].chars) * 1000) / 34);
    expect(spans[1]).toBe(through - Math.round((pieces[0].chars * 1000) / 34) + 220);
  });
});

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

/** A server that answers only when the test says so, one request at a time as the queue asks for them. */
function fakeServer() {
  const requests: Request[] = [];
  globalThis.fetch = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise((resolve) => {
        requests.push({
          body: JSON.parse(String(init.body)),
          resolve: (res) => resolve(res),
        });
      }),
  ) as unknown as typeof fetch;
  return requests;
}

function clip(): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    blob: async () => new Blob(["wav"]),
  } as unknown as Response;
}

/** Audio elements the test can end by hand, so the order of playback is the test's to choose. */
function fakeAudio() {
  const plays: { src: string; end: () => void }[] = [];
  let n = 0;
  URL.createObjectURL = () => `blob:piece-${(n += 1)}`;
  URL.revokeObjectURL = () => undefined;
  class FakeAudio {
    playbackRate = 1;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public src: string) {}
    play() {
      plays.push({ src: this.src, end: () => this.onended?.() });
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

describe("neural keep-up asks for the first sentence at once, and the next one while it plays", () => {
  it("asks for the first sentence, not the whole line, and prefetches the second", async () => {
    neuralSettings();
    const requests = fakeServer();
    fakeAudio();
    const queue = createSpeechQueue({ catchUp: () => true, smooth: () => true });
    queue.add(`${FIRST} ${SECOND}`);
    await flush();
    expect(requests.map((r) => r.body.input)).toEqual([FIRST, SECOND]);
  });

  it("plays the sentences in order, each after the one before it has ended", async () => {
    neuralSettings();
    const requests = fakeServer();
    const plays = fakeAudio();
    const queue = createSpeechQueue({ catchUp: () => true, smooth: () => true });
    queue.add(`${FIRST} ${SECOND}`);
    await flush();
    requests[0].resolve(clip());
    await flush();
    await flush();
    requests[1].resolve(clip());
    await flush();
    expect(plays.length).toBe(1);
    plays[0].end();
    await flush();
    await flush();
    expect(plays.length).toBe(2);
  });
});

describe("the device voice keeps the whole line, since it makes no clips to wait for", () => {
  it("never asks the server for a piece of a device line", async () => {
    globalThis.localStorage = {
      getItem: (k: string) =>
        k === "iris.ttsSettings" ? JSON.stringify({ quality: "device" }) : null,
      setItem: () => undefined,
    } as unknown as Storage;
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const queue = createSpeechQueue({ catchUp: () => true, smooth: () => true });
    queue.add(`${FIRST} ${SECOND}`);
    await flush();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
