import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deviceVoices,
  isSpeaking,
  loadNativeVoices,
  speakText,
  stopSpeaking,
} from "../www/bot-voice.js";
import { channelOptionsHtml, speechPanelHtml } from "../www/live-speech.js";

type Fake = Record<string, ReturnType<typeof vi.fn>>;

/** Makes the page look like the Android app, with the IrisLink plugin given. */
function androidApp(plugin: Fake, saved: object = {}) {
  (globalThis as Record<string, unknown>).Capacitor = {
    isNativePlatform: () => true,
    Plugins: { IrisLink: plugin },
  };
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => (k === "iris.ttsSettings" ? JSON.stringify(saved) : null),
    setItem: () => undefined,
  };
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function deferred<T>() {
  let resolve: (v: T) => void = () => undefined;
  let reject: (e: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  // Stop first, while the plugin is still there to be told.
  stopSpeaking();
  delete (globalThis as Record<string, unknown>).Capacitor;
  delete (globalThis as Record<string, unknown>).localStorage;
});

describe("read-aloud on the Android app", () => {
  it("speaks through the phone's engine on the saved channel and voice", async () => {
    const speak = vi.fn(() => Promise.resolve({}));
    androidApp(
      { speak, stopSpeaking: vi.fn(() => Promise.resolve()) },
      { channel: "notification", deviceVoice: "en-us-x-a" },
    );
    const onDone = vi.fn();
    expect(speakText("Hello there.", { onDone })).toBe(true);
    await flush();
    // The call also carries the line's id, so the phone's "speechStarted" notice can find the line it belongs to.
    expect(speak).toHaveBeenCalledWith({
      text: "Hello there.",
      channel: "notification",
      voice: "en-us-x-a",
      id: expect.any(String),
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("defaults to the media channel when none is saved", async () => {
    const speak = vi.fn(() => Promise.resolve({}));
    androidApp({ speak, stopSpeaking: vi.fn(() => Promise.resolve()) });
    speakText("Hi.");
    await flush();
    expect(speak.mock.calls[0]?.[0]).toMatchObject({ channel: "media", voice: "" });
  });

  it("reports a failure as native, and still moves the queue on", async () => {
    const speak = vi.fn(() => Promise.reject(new Error("no-engine")));
    androidApp({ speak, stopSpeaking: vi.fn(() => Promise.resolve()) });
    const onDone = vi.fn();
    const onFail = vi.fn();
    speakText("Will not speak.", { onDone, onFail });
    await flush();
    expect(onFail).toHaveBeenCalledWith("native");
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(isSpeaking()).toBe(false);
  });

  it("moves the queue on when the phone itself stops an utterance", async () => {
    const speak = vi.fn(() => Promise.resolve({ stopped: true }));
    androidApp({ speak, stopSpeaking: vi.fn(() => Promise.resolve()) });
    const onDone = vi.fn();
    speakText("Stopped part way.", { onDone });
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(isSpeaking()).toBe(false);
  });

  it("stops a reply that is still waiting, and its end does not call done", async () => {
    const pending = deferred<Record<string, unknown>>();
    const speak = vi.fn(() => pending.promise);
    const stop = vi.fn(() => Promise.resolve());
    androidApp({ speak, stopSpeaking: stop });
    const onDone = vi.fn();
    speakText("This is cut off.", { onDone });
    expect(isSpeaking()).toBe(true);
    stopSpeaking();
    expect(stop).toHaveBeenCalled();
    expect(isSpeaking()).toBe(false);
    pending.resolve({});
    await flush();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("fills the voice list from the phone's voices, English first, then the other languages", async () => {
    androidApp({
      voices: vi.fn(() =>
        Promise.resolve({
          voices: [
            { name: "de-de-x-deb", lang: "de-DE" },
            { name: "en-us-x-tpc", lang: "en-US" },
          ],
        }),
      ),
    });
    await loadNativeVoices();
    expect(deviceVoices().map((v) => v.name)).toEqual(["en-us-x-tpc", "de-de-x-deb"]);
  });

  it("offers the channel picker and a Test voice button in the Android panel", () => {
    const html = speechPanelHtml({
      on: true,
      settings: {
        quality: "device",
        neuralVoice: "af_heart",
        deviceVoice: "",
        url: "",
        channel: "alarm",
      },
      deviceVoices: [],
      native: true,
    });
    expect(html).toContain("data-le-tts-channel");
    expect(html).toContain("data-le-tts-test");
    expect(html).toContain('<option value="alarm" selected>Alarm</option>');
    expect(html).not.toContain("data-le-tts-quality");
  });

  it("shows Language, Accent and Voice dropdowns for the device voices", () => {
    const html = speechPanelHtml({
      on: true,
      settings: { quality: "device", neuralVoice: "af_heart", deviceVoice: "", url: "" },
      deviceVoices: [
        { name: "en-us-x-tpc", lang: "en-US" },
        { name: "en-gb-x-rjs", lang: "en-GB" },
        { name: "de-de-x-deb", lang: "de-DE" },
      ],
      native: true,
    });
    expect(html).toContain("data-le-tts-lang");
    expect(html).toContain("data-le-tts-accent");
    expect(html).toContain("data-le-tts-voice");
    expect(html).toContain('<option value="en" selected>English</option>');
    expect(html).toContain('<option value="US" selected>United States</option>');
    expect(html).toContain('<option value="de">German</option>');
    expect(html).toContain('<option value="en-us-x-tpc" selected>en-us-x-tpc</option>');
    expect(html).not.toContain("en-gb-x-rjs");
  });

  it("keeps the default channel selected when the saved one is unknown", () => {
    expect(channelOptionsHtml("ringtone")).toContain(
      '<option value="media" selected>Media</option>',
    );
  });
});
