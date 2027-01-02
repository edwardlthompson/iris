import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NEWS_SPEECH_SEEN_KEY,
  TTS_ON_KEY,
  isBriefingSpeechBot,
  isNewsBot,
  latestSpeechEntry,
  maybeSpeakUnreadBriefingSpeech,
  readAloudOnForBot,
  stopSpeaking,
} from "../www/bot-voice.js";

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const liveEditSrc = readFileSync(join(www, "live-edit-ui.js"), "utf8");

afterEach(() => {
  stopSpeaking();
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis;
  delete (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe("Briefing bot read-aloud defaults and startup playback", () => {
  it("defaults read-aloud ON for News Bot and Personal Assistant only while keeping Live view and other bots OFF", () => {
    const empty = memoryStorage();
    expect(isNewsBot("News Bot")).toBe(true);
    expect(isBriefingSpeechBot("News Bot")).toBe(true);
    expect(isBriefingSpeechBot({ name: "Personal Assistant" })).toBe(true);
    expect(isBriefingSpeechBot("Argus Report")).toBe(false);

    expect(readAloudOnForBot("News Bot", empty)).toBe(true);
    expect(readAloudOnForBot("Personal Assistant", empty)).toBe(true);
    expect(readAloudOnForBot("Argus Report", empty)).toBe(false);
    expect(readAloudOnForBot("Chef Bot", empty)).toBe(false);

    // Live view toggle logic stays off by default when TTS_ON_KEY is unset.
    expect(liveEditSrc).toContain('globalThis.localStorage?.getItem(TTS_ON_KEY) === "on"');
    expect(liveEditSrc).toContain('export { TTS_ON_KEY, readAloudOnForBot } from "./bot-voice.js"');

    const explicitOff = memoryStorage({ [TTS_ON_KEY]: "off" });
    expect(readAloudOnForBot("News Bot", explicitOff)).toBe(false);
    expect(readAloudOnForBot("Personal Assistant", explicitOff)).toBe(false);
    expect(readAloudOnForBot("Argus Report", explicitOff)).toBe(false);

    const explicitOn = memoryStorage({ [TTS_ON_KEY]: "on" });
    expect(readAloudOnForBot("News Bot", explicitOn)).toBe(true);
    expect(readAloudOnForBot("Personal Assistant", explicitOn)).toBe(true);
    expect(readAloudOnForBot("Argus Report", explicitOn)).toBe(true);
  });

  it("finds only the newest speech-tagged entry", () => {
    const entries = [
      { role: "schedule", text: "Old script", kind: "speech", speech: true, at: 10 },
      { role: "schedule", text: "Full briefing markdown...", at: 11 },
      { role: "schedule", text: "New script", kind: "speech", speech: true, at: 20 },
      { role: "user", text: "Thanks", at: 21 },
    ];
    expect(latestSpeechEntry(entries)).toMatchObject({ text: "New script", at: 20 });
    expect(latestSpeechEntry([{ role: "schedule", text: "No speech tag", at: 1 }])).toBeNull();
  });

  it("tracks seen scripts independently for News Bot and Personal Assistant and skips repeats", () => {
    const storage = memoryStorage();
    const speak = vi.fn(() => true);
    const newsEntries = [
      {
        role: "schedule",
        kind: "speech",
        speech: true,
        text: "Good morning Edward. Kotlin updated.",
        at: 100,
      },
    ];
    const paEntries = [
      {
        role: "schedule",
        kind: "speech",
        speech: true,
        text: "Good morning Edward. Coffee tour today.",
        at: 101,
      },
    ];

    const firstNews = maybeSpeakUnreadBriefingSpeech({
      botId: "76ccfee1",
      botName: "News Bot",
      entries: newsEntries,
      storage,
      speak,
    });
    const firstPa = maybeSpeakUnreadBriefingSpeech({
      botId: "3bcf5a41",
      botName: "Personal Assistant",
      entries: paEntries,
      storage,
      speak,
    });
    expect(firstNews.spoke).toBe(true);
    expect(firstPa.spoke).toBe(true);
    expect(speak).toHaveBeenCalledTimes(2);
    const saved = JSON.parse(storage.getItem(NEWS_SPEECH_SEEN_KEY) || "{}");
    expect(saved["76ccfee1"]).toContain("76ccfee1:100:");
    expect(saved["3bcf5a41"]).toContain("3bcf5a41:101:");

    // Reopening either bot does not re-speak.
    expect(
      maybeSpeakUnreadBriefingSpeech({
        botId: "76ccfee1",
        botName: "News Bot",
        entries: newsEntries,
        storage,
        speak,
      }),
    ).toEqual({ spoke: false, reason: "already_spoken" });
    expect(
      maybeSpeakUnreadBriefingSpeech({
        botId: "3bcf5a41",
        botName: "Personal Assistant",
        entries: paEntries,
        storage,
        speak,
      }),
    ).toEqual({ spoke: false, reason: "already_spoken" });
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it("queues News Bot and Personal Assistant sequentially without cutting off the first", () => {
    const spoken: Array<{ text: string; onend?: (() => void) | null }> = [];
    class FakeUtterance {
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onstart: (() => void) | null = null;
      voice: unknown = null;
      rate = 1;
      constructor(public text: string) {}
    }
    const synth = {
      speaking: false,
      cancel: vi.fn(),
      getVoices: () => [],
      speak: vi.fn((utt: FakeUtterance) => {
        spoken.push(utt);
      }),
    };
    globalThis.SpeechSynthesisUtterance =
      FakeUtterance as unknown as typeof SpeechSynthesisUtterance;
    globalThis.speechSynthesis = synth as unknown as SpeechSynthesis;
    const storage = memoryStorage();
    globalThis.localStorage = storage as unknown as Storage;

    const r1 = maybeSpeakUnreadBriefingSpeech({
      botId: "76ccfee1",
      botName: "News Bot",
      entries: [
        {
          role: "schedule",
          kind: "speech",
          speech: true,
          text: "Good morning Edward. News item.",
          at: 1,
        },
      ],
      storage,
    });
    const r2 = maybeSpeakUnreadBriefingSpeech({
      botId: "3bcf5a41",
      botName: "Personal Assistant",
      entries: [
        {
          role: "schedule",
          kind: "speech",
          speech: true,
          text: "Good morning Edward. Assistant item.",
          at: 2,
        },
      ],
      storage,
    });
    expect(r1.spoke).toBe(true);
    expect(r2.spoke).toBe(true);
    // Only the first starts immediately; the second waits in the queue until the first finishes.
    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.text).toContain("News item");
    spoken[0]?.onend?.();
    expect(spoken).toHaveLength(2);
    expect(spoken[1]?.text).toContain("Assistant item");
  });

  it("does not speak when read-aloud is explicitly off or for non-briefing bots", () => {
    const speak = vi.fn(() => true);
    const entries = [
      {
        role: "schedule",
        kind: "speech",
        speech: true,
        text: "Good morning Edward. Alert.",
        at: 100,
      },
    ];
    expect(
      maybeSpeakUnreadBriefingSpeech({
        botId: "3bcf5a41",
        botName: "Personal Assistant",
        entries,
        storage: memoryStorage({ [TTS_ON_KEY]: "off" }),
        speak,
      }),
    ).toEqual({ spoke: false, reason: "read_aloud_off" });
    expect(
      maybeSpeakUnreadBriefingSpeech({
        botId: "de91634c",
        botName: "Argus Report",
        entries,
        storage: memoryStorage(),
        speak,
      }),
    ).toEqual({ spoke: false, reason: "not_briefing_bot" });
    expect(speak).not.toHaveBeenCalled();
  });

  it("does not mark the script as seen when speech synthesis fails to start", () => {
    const storage = memoryStorage();
    const speak = vi.fn(() => false);
    const entries = [
      {
        role: "schedule",
        kind: "speech",
        speech: true,
        text: "Good morning Edward. Retry test.",
        at: 500,
      },
    ];
    const res = maybeSpeakUnreadBriefingSpeech({
      botId: "3bcf5a41",
      botName: "Personal Assistant",
      entries,
      storage,
      speak,
    });
    expect(res).toEqual({ spoke: false, reason: "speech_unavailable" });
    expect(storage.getItem(NEWS_SPEECH_SEEN_KEY)).toBeNull();
  });

  it("wires boot.js and live-edit-ui.js to the native Android briefing speech bridge", () => {
    const bootSrc = readFileSync(join(www, "boot.js"), "utf8");
    const nativeSrc = readFileSync(join(www, "native-link.js"), "utf8");
    expect(bootSrc).toContain('msg.type === "briefing_speech"');
    expect(bootSrc).toContain("nativeSpeakBriefing(");
    expect(bootSrc).toContain("syncNativeBriefingTtsPrefs(");
    expect(liveEditSrc).toContain('syncNativeBriefingTtsPrefs({ mode: ttsOn ? "on" : "off" })');
    expect(nativeSrc).toContain("p.speakBriefing(");
    expect(nativeSrc).toContain("p.setBriefingTtsPrefs(");
  });
});
