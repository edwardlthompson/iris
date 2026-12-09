import { describe, expect, it, beforeEach } from "vitest";
import { speakText } from "../www/bot-voice.js";

describe("speakText reports a Neural voice that cannot speak", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
  });

  it("says no-server when Neural is set with no address, then answers the done callback", () => {
    globalThis.localStorage.setItem(
      "iris.ttsSettings",
      JSON.stringify({ quality: "neural", url: "" }),
    );
    const fails: string[] = [];
    let done = false;
    speakText("Hello there.", {
      onDone: () => (done = true),
      onFail: (why: string) => fails.push(why),
    });
    expect(fails).toEqual(["no-server"]);
    expect(done).toBe(true);
  });

  it("does not report a failure on the device voice", () => {
    globalThis.localStorage.setItem(
      "iris.ttsSettings",
      JSON.stringify({ quality: "device", url: "" }),
    );
    const fails: string[] = [];
    speakText("Hello there.", { onDone: () => {}, onFail: (why: string) => fails.push(why) });
    expect(fails).toEqual([]);
  });
});
