import { describe, expect, it, vi } from "vitest";
import { deliverVoiceReply } from "../www/voice-reply-route.js";

// boot.js runs host messages through one if / else chain, and the Voices sheet's handler used to take the engine list
// first. The Audio tab then sat on "Checking local voice engines…" forever. The reply must reach both consumers.
describe("voice_engines_result reaches the Voices sheet and the Audio tab", () => {
  it("gives the engine list to both consumers, once each", () => {
    const voices = { handle: vi.fn(() => true) };
    const audio = { onMessage: vi.fn() };
    const msg = {
      type: "voice_engines_result",
      engines: [{ id: "kokoro", installed: true, running: true }],
    };

    expect(deliverVoiceReply(msg, { voices, audio })).toBe(true);
    expect(voices.handle).toHaveBeenCalledTimes(1);
    expect(voices.handle).toHaveBeenCalledWith(msg);
    expect(audio.onMessage).toHaveBeenCalledTimes(1);
    expect(audio.onMessage).toHaveBeenCalledWith(msg);
  });

  it("still reaches the Voices sheet when the Audio tab is not open", () => {
    const voices = { handle: vi.fn(() => true) };
    const msg = { type: "voice_engines_result", engines: [] };

    expect(deliverVoiceReply(msg, { voices, audio: null })).toBe(true);
    expect(voices.handle).toHaveBeenCalledWith(msg);
  });

  it("leaves every other host message to the chain", () => {
    const voices = { handle: vi.fn(() => true) };
    const audio = { onMessage: vi.fn() };

    expect(
      deliverVoiceReply({ type: "voice_progress", engineId: "kokoro" }, { voices, audio }),
    ).toBe(false);
    expect(deliverVoiceReply({ type: "voice_list_result", engines: [] }, { voices, audio })).toBe(
      false,
    );
    expect(deliverVoiceReply(null, { voices, audio })).toBe(false);
    expect(voices.handle).not.toHaveBeenCalled();
    expect(audio.onMessage).not.toHaveBeenCalled();
  });
});
