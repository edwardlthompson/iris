import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  active: false,
  desktop: false,
  recording: false,
  startDesktop: vi.fn(async () => "Mic"),
  stopDesktop: vi.fn(async () => "hello desktop"),
}));

vi.mock("../www/voice.js", () => ({
  dictationActive: () => h.active,
  startDictation: h.start,
  stopDictation: h.stop,
  voiceSupported: () => true,
}));
vi.mock("../www/voice-desktop.js", () => ({
  desktopDictationAvailable: () => h.desktop,
  recordingNow: () => h.recording,
  savedMic: () => null,
  startDesktopDictation: h.startDesktop,
  stopDesktopDictation: h.stopDesktop,
}));

import { toggleBotMic } from "../www/bot-voice.js";

beforeEach(() => {
  h.start.mockReset();
  h.stop.mockReset();
  h.startDesktop.mockClear();
  h.stopDesktop.mockClear();
  h.active = false;
  h.desktop = false;
  h.recording = false;
});

describe("bot microphone uses the coding chat's dictation engine", () => {
  it("starts shared dictation and reports partial and final words", async () => {
    let partial: (t: string) => void = () => undefined;
    let final: (t: string) => void = () => undefined;
    h.start.mockImplementation(async (o: { onPartial: typeof partial; onFinal: typeof final }) => {
      partial = o.onPartial;
      final = o.onFinal;
      await new Promise<void>((r) => setTimeout(r, 0));
    });
    const transcripts: Array<[string, boolean]> = [];
    const states: boolean[] = [];
    const started = toggleBotMic({
      onTranscript: (t, f) => transcripts.push([t, f]),
      onState: (s) => states.push(s),
      onError: () => undefined,
    });
    expect(started).toBe(true);
    expect(h.start).toHaveBeenCalledTimes(1);
    partial("hel");
    final("hello news");
    await new Promise<void>((r) => setTimeout(r, 5));
    expect(transcripts).toEqual([
      ["hel", false],
      ["hello news", true],
    ]);
    expect(states).toEqual([true, false]);
  });

  it("stops shared dictation on a second tap instead of starting again", () => {
    h.active = true;
    const stopped = toggleBotMic({});
    expect(stopped).toBe(true);
    expect(h.stop).toHaveBeenCalledTimes(1);
    expect(h.start).not.toHaveBeenCalled();
  });

  it("uses the desktop microphone path when the desktop app is present", async () => {
    h.desktop = true;
    const started = toggleBotMic({ onTranscript: () => undefined });
    expect(started).toBe(true);
    expect(h.startDesktop).toHaveBeenCalledTimes(1);
    expect(h.start).not.toHaveBeenCalled();
    h.recording = true;
    const stopped = toggleBotMic({ onTranscript: () => undefined });
    expect(stopped).toBe(true);
    expect(h.stopDesktop).toHaveBeenCalledTimes(1);
  });
});
