/**
 * The desktop shell reports a native platform for its IrisLink bridge, so the web UI's isNativeApp() is true there.
 * Read-aloud must still follow the desktop path (the browser voices and the local neural server). Only the Android
 * app's own engine counts as the Android read-aloud path.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const sheet = vi.hoisted(() => ({
  onAction: null as null | ((action: string, engineId: string) => void),
}));

vi.mock("../www/voice-engines-ui.js", () => ({
  repaintVoiceEnginesSheet: () => undefined,
  showVoiceEnginesSheet: (
    _cards: unknown,
    opts: { onAction: (action: string, engineId: string) => void },
  ) => {
    sheet.onAction = opts.onAction;
  },
}));

import { speakText, ttsSettings } from "../www/bot-voice.js";
import { speechPanelHtml } from "../www/live-speech.js";
import { isAndroidSpeech, isNativeApp } from "../www/native-link.js";
import { createVoiceEngines } from "../www/voice-engines-controller.js";

const g = globalThis as Record<string, unknown>;
const KOKORO_URL = "http://127.0.0.1:8880/v1/audio/speech";

type Store = Record<string, string>;

function storageOver(store: Store) {
  return {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
  };
}

/** The desktop shell: Tauri's internals, and the IrisLink bridge its Rust side injects as window.Capacitor. */
function desktopShell(store: Store = {}) {
  g.__TAURI_INTERNALS__ = { invoke: vi.fn() };
  g.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      IrisLink: {
        speak: vi.fn(() => Promise.reject("no native speech on desktop")),
        voices: vi.fn(() => Promise.resolve({ voices: [] })),
      },
    },
  };
  g.localStorage = storageOver(store);
}

/** The Android app: a real Capacitor native platform with the IrisLink plugin, and no Tauri shell. */
function androidApp(store: Store = {}) {
  g.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { IrisLink: { speak: vi.fn(), voices: vi.fn(() => Promise.resolve({ voices: [] })) } },
  };
  g.localStorage = storageOver(store);
}

/** A plain browser tab: no native platform, no Tauri shell. */
function browserPage(store: Store = {}) {
  g.localStorage = storageOver(store);
}

afterEach(() => {
  delete g.__TAURI_INTERNALS__;
  delete g.Capacitor;
  delete g.localStorage;
  delete g.fetch;
  delete g.Audio;
  sheet.onAction = null;
});

describe("isAndroidSpeech", () => {
  it("is false in a browser", () => {
    browserPage();
    expect(isAndroidSpeech()).toBe(false);
  });

  it("is true in the Android app", () => {
    androidApp();
    expect(isAndroidSpeech()).toBe(true);
  });

  it("is false on the desktop, which also reports a native platform", () => {
    desktopShell();
    expect(isNativeApp()).toBe(true);
    expect(isAndroidSpeech()).toBe(false);
  });
});

describe("read-aloud on the desktop", () => {
  it("keeps the saved neural voice and its server", () => {
    desktopShell({
      "iris.ttsSettings": JSON.stringify({
        quality: "neural",
        url: KOKORO_URL,
        neuralVoice: "af_bella",
      }),
    });
    const s = ttsSettings();
    expect(s.quality).toBe("neural");
    expect(s.url).toBe(KOKORO_URL);
    expect(s.neuralVoice).toBe("af_bella");
  });

  it("the panel offers Neural, the server address and the Voices sheet", () => {
    desktopShell({ "iris.ttsSettings": JSON.stringify({ quality: "neural", url: KOKORO_URL }) });
    const html = speechPanelHtml({
      on: true,
      catchUp: false,
      settings: ttsSettings(),
      deviceVoices: [],
      native: isAndroidSpeech(),
    });
    expect(html).toContain("Neural (local server)");
    expect(html).toContain("data-le-tts-url");
    expect(html).toContain("data-le-voices");
  });

  it("speaks through the local server, not the IrisLink bridge", () => {
    desktopShell({ "iris.ttsSettings": JSON.stringify({ quality: "neural", url: KOKORO_URL }) });
    const fetchMock = vi.fn(() => new Promise<never>(() => undefined));
    g.fetch = fetchMock;
    g.Audio = class {};
    speakText("Hello there.", { onDone: () => undefined, onFail: () => undefined });
    expect(fetchMock).toHaveBeenCalledWith(KOKORO_URL, expect.objectContaining({ method: "POST" }));
    const bridge = (g.Capacitor as { Plugins: { IrisLink: { speak: ReturnType<typeof vi.fn> } } })
      .Plugins.IrisLink;
    expect(bridge.speak).not.toHaveBeenCalled();
  });
});

describe("the Voices sheet", () => {
  const kokoro = {
    id: "kokoro",
    label: "Kokoro 82M",
    url: KOKORO_URL,
    installed: true,
    running: true,
    port: 8880,
  };

  it("on the desktop, Use makes Kokoro the read-aloud voice", () => {
    desktopShell();
    const status: string[] = [];
    const engines = createVoiceEngines({
      send: () => undefined,
      setStatus: (t: string) => status.push(t),
    });
    engines.handle({ type: "voice_engines_result", engines: [kokoro] });
    engines.open();
    sheet.onAction?.("use", "kokoro");
    expect(ttsSettings().quality).toBe("neural");
    expect(ttsSettings().url).toBe(KOKORO_URL);
    expect(status.at(-1)).toBe("Kokoro 82M is now the read-aloud voice.");
  });

  it("in the Android app, Use still keeps the phone's own voice", () => {
    androidApp();
    const status: string[] = [];
    const engines = createVoiceEngines({
      send: () => undefined,
      setStatus: (t: string) => status.push(t),
    });
    engines.handle({ type: "voice_engines_result", engines: [kokoro] });
    engines.open();
    sheet.onAction?.("use", "kokoro");
    expect(ttsSettings().quality).toBe("device");
    expect(status.at(-1)).toBe(
      "Android reads aloud with its own voices. Neural voices are for the desktop.",
    );
  });
});
