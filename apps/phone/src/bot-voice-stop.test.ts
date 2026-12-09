import { afterEach, describe, expect, it, vi } from "vitest";
import { speakText, stopSpeaking } from "../www/bot-voice.js";

const URL_SPEECH = "http://127.0.0.1:8880/v1/audio/speech";

function neuralSettings() {
  globalThis.localStorage = {
    getItem: (k: string) =>
      k === "iris.ttsSettings"
        ? JSON.stringify({ quality: "neural", url: URL_SPEECH, neuralVoice: "af_heart" })
        : null,
    setItem: () => undefined,
  } as unknown as Storage;
}

afterEach(() => {
  stopSpeaking();
  delete (globalThis as { localStorage?: unknown }).localStorage;
  delete (globalThis as { fetch?: unknown }).fetch;
  delete (globalThis as { Audio?: unknown }).Audio;
});

describe("stopping read-aloud", () => {
  it("does not play a neural reply that arrives after the stop", async () => {
    neuralSettings();
    let finishFetch: () => void = () => undefined;
    // The fetch ignores the abort signal on purpose: only the generation check may stop the reply.
    globalThis.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          finishFetch = () => resolve({ ok: true, blob: async () => ({}) } as unknown as Response);
        }),
    ) as unknown as typeof fetch;
    const played: string[] = [];
    class FakeAudio {
      constructor(public src: string) {}
      play() {
        played.push(this.src);
        return Promise.resolve();
      }
      pause() {}
    }
    globalThis.Audio = FakeAudio as unknown as typeof Audio;
    URL.createObjectURL = () => "blob:test";
    URL.revokeObjectURL = () => undefined;
    const onDone = vi.fn();

    speakText("This reply should be silenced.", { onDone });
    stopSpeaking();
    finishFetch();
    await new Promise((r) => setTimeout(r, 0));

    expect(played).toEqual([]);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("plays a neural reply that is not stopped", async () => {
    neuralSettings();
    globalThis.fetch = vi.fn(
      async () => ({ ok: true, blob: async () => ({}) }) as unknown as Response,
    ) as unknown as typeof fetch;
    const played: string[] = [];
    class FakeAudio {
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public src: string) {}
      play() {
        played.push(this.src);
        queueMicrotask(() => this.onended?.());
        return Promise.resolve();
      }
      pause() {}
    }
    globalThis.Audio = FakeAudio as unknown as typeof Audio;
    URL.createObjectURL = () => "blob:kept";
    URL.revokeObjectURL = () => undefined;
    const onDone = vi.fn();

    speakText("This one plays.", { onDone });
    await new Promise((r) => setTimeout(r, 10));

    expect(played).toEqual(["blob:kept"]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
