import { afterEach, describe, expect, it, vi } from "vitest";
import { joinDictation, startDictation } from "../www/voice.js";

describe("joinDictation", () => {
  it("adds the spoken words after existing text with a space", () => {
    expect(joinDictation("Check the build", "and the tests")).toBe("Check the build and the tests");
  });

  it("does not add a second space after a trailing space or newline", () => {
    expect(joinDictation("Check the build ", "now")).toBe("Check the build now");
    expect(joinDictation("Line one\n", "line two")).toBe("Line one\nline two");
  });

  it("starts the message cleanly when the box is empty", () => {
    expect(joinDictation("", "hello")).toBe("hello");
  });

  it("keeps the existing text when nothing was heard", () => {
    expect(joinDictation("keep me", "")).toBe("keep me");
  });
});

describe("startDictation native error surfacing", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).Capacitor;
  });

  it("works when native addListener returns a plain handle object instead of a Promise", async () => {
    const remove = vi.fn();
    (globalThis as Record<string, unknown>).Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        IrisLink: {
          requestMic: async () => ({ microphone: true }),
          addListener: () => ({ remove }),
          listen: async () => ({ text: "Hello Iris" }),
          stopListening: async () => {},
        },
      },
    };
    const onFinal = vi.fn();
    const onError = vi.fn();
    await startDictation({ onPartial: () => {}, onLevel: () => {}, onFinal, onError });
    expect(onError).not.toHaveBeenCalled();
    expect(onFinal).toHaveBeenCalledWith("Hello Iris");
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("reports plugin listen errors when no text was captured", async () => {
    (globalThis as Record<string, unknown>).Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        IrisLink: {
          requestMic: async () => ({ microphone: true }),
          addListener: async () => ({ remove: () => {} }),
          listen: async () => ({ text: "", error: "error 5" }),
          stopListening: async () => {},
        },
      },
    };
    const onFinal = vi.fn();
    const onError = vi.fn();
    await startDictation({ onPartial: () => {}, onFinal, onError });
    expect(onFinal).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith("Dictation failed (error 5).");
  });
});
