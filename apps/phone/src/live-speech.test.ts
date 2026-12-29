import { describe, expect, it } from "vitest";
import {
  createNarrator,
  lineFor,
  speechPanelHtml,
  takeSentences,
  voiceOptionsHtml,
  voicePickHtml,
} from "../www/live-speech.js";
import { readFilter } from "../www/live-filter.js";

const ALL = () => true;

describe("takeSentences", () => {
  it("speaks up to the last sentence end and holds the rest", () => {
    expect(takeSentences("First one. Second one. Half a sen")).toEqual({
      ready: "First one. Second one.",
      rest: " Half a sen",
    });
  });

  it("holds text with no sentence end, until it is long", () => {
    expect(takeSentences("still typing")).toEqual({ ready: "", rest: "still typing" });
    const long = "x".repeat(401);
    expect(takeSentences(long)).toEqual({ ready: long, rest: "" });
  });
});

describe("lineFor", () => {
  it("reads a finished turn with its time", () => {
    expect(lineFor({ kind: "end", elapsedMs: 42_000 })).toBe("Done in 42 seconds.");
    expect(lineFor({ kind: "end" })).toBe("Done.");
  });

  it("reads a tool action and a changed file by its name", () => {
    expect(lineFor({ kind: "tool", verb: "reading", target: "src/app.ts" })).toBe(
      "reading src/app.ts",
    );
    expect(lineFor({ kind: "edit", file: "C:\\work\\app.ts", summary: "adds a retry" })).toBe(
      "Changed app.ts: adds a retry",
    );
  });

  it("reads only a failed result", () => {
    expect(lineFor({ kind: "result", ok: true, text: "fine" })).toBeNull();
    expect(lineFor({ kind: "result", ok: false, text: "exit 1" })).toBe("Failed: exit 1");
  });

  it("does not read a start event", () => {
    expect(lineFor({ kind: "start", model: "x" })).toBeNull();
  });
});

describe("createNarrator", () => {
  it("speaks a finished sentence of reply text as it arrives", () => {
    const n = createNarrator(ALL);
    expect(
      n.feed({ kind: "thought", part: "text", text: "Done with the fix. Now the test" }),
    ).toEqual([{ category: "prompts", text: "Done with the fix." }]);
    expect(n.feed({ kind: "thought", part: "text", text: " passes." })).toEqual([
      { category: "prompts", text: "Now the test passes." },
    ]);
    expect(n.feed({ kind: "end", elapsedMs: 1000 })).toEqual([
      { category: "lifecycle", text: "Done in 1 seconds." },
    ]);
  });

  it("reads thinking under its own category, so the filter can hide it", () => {
    const onlyPrompts = createNarrator((cat) => cat === "prompts");
    expect(
      onlyPrompts.feed({ kind: "thought", part: "thinking", text: "Weighing two options." }),
    ).toEqual([]);
    const withThinking = createNarrator((cat) => cat === "thinking");
    expect(
      withThinking.feed({ kind: "thought", part: "thinking", text: "Weighing two options. " }),
    ).toEqual([{ category: "thinking", text: "Weighing two options." }]);
  });

  it("skips a kind the filter does not show", () => {
    const n = createNarrator((cat) => cat !== "actions");
    expect(n.feed({ kind: "tool", verb: "running", target: "npm test" })).toEqual([]);
    expect(n.feed({ kind: "note", text: "Heads up." })).toEqual([
      { category: "others", text: "Heads up." },
    ]);
  });

  it("speaks held text before a later event, so order is kept", () => {
    const n = createNarrator(ALL);
    n.feed({ kind: "thought", part: "text", text: "Almost there" });
    expect(n.feed({ kind: "tool", verb: "reading", target: "a.ts" })).toEqual([
      { category: "prompts", text: "Almost there" },
      { category: "actions", text: "reading a.ts" },
    ]);
  });
});

describe("the read-aloud panel", () => {
  it("on Android shows only the switch and the device voice, with no neural controls", () => {
    const html = speechPanelHtml({
      on: true,
      native: true,
      settings: {
        quality: "neural",
        neuralVoice: "af_heart",
        deviceVoice: "",
        url: "http://127.0.0.1:8880/v1/audio/speech",
      },
      deviceVoices: [{ name: "Aria", lang: "en-US" }],
    });
    expect(html).toContain("data-le-tts-on checked");
    expect(html).toContain("data-le-tts-voice");
    expect(html).toContain("Aria");
    expect(html).not.toContain("data-le-tts-quality");
    expect(html).not.toContain("data-le-tts-url");
    expect(html).not.toContain("Get better voices");
    expect(html).not.toContain("Kokoro");
    expect(html).not.toContain("af_heart");
  });

  it("shows the switch unchecked when read aloud is off", () => {
    const html = speechPanelHtml({
      on: false,
      settings: { quality: "device", neuralVoice: "af_heart", deviceVoice: "", url: "" },
      deviceVoices: [{ name: "Aria", lang: "en-US" }],
    });
    expect(html).toContain("data-le-tts-on");
    expect(html).not.toContain("data-le-tts-on checked");
    expect(html).toContain('value="device" selected');
  });

  it("lists the neural voices for neural quality, and the device voices otherwise", () => {
    const settings = {
      quality: "neural",
      neuralVoice: "am_adam",
      deviceVoice: "",
      url: "http://x",
    };
    const neural = voiceOptionsHtml("neural", settings, [{ name: "Aria", lang: "en-US" }]);
    expect(neural).toContain('value="am_adam" selected');
    expect(neural).not.toContain("Aria");
    const device = voiceOptionsHtml("device", { ...settings, deviceVoice: "Aria" }, [
      { name: "Aria", lang: "en-US" },
      { name: "Zira", lang: "en-US" },
    ]);
    expect(device).toContain('value="Aria" selected');
    expect(device).toContain("Zira");
  });

  it("picks device voices by language, then accent, then voice name", () => {
    const voices = [
      { name: "Aria", lang: "en-US" },
      { name: "Daniel", lang: "en-GB" },
      { name: "Anna", lang: "de-DE" },
    ];
    const html = voicePickHtml(
      "device",
      { deviceLang: "en", deviceAccent: "GB", deviceVoice: "" },
      voices,
    );
    expect(html).toContain("<select data-le-tts-lang>");
    expect(html).toContain('<option value="en" selected>English</option>');
    expect(html).toContain('<option value="GB" selected>United Kingdom</option>');
    expect(html).toContain('<option value="Daniel" selected>Daniel</option>');
    expect(html).not.toContain("Aria");
  });

  it("keeps the neural voice as a single list", () => {
    const html = voicePickHtml("neural", { neuralVoice: "bm_george", deviceVoice: "" }, [
      { name: "Aria", lang: "en-US" },
    ]);
    expect(html).not.toContain("data-le-tts-lang");
    expect(html).toContain('value="bm_george" selected');
  });

  it("offers a default when no device voice has loaded yet", () => {
    expect(voiceOptionsHtml("device", { deviceVoice: "" }, [])).toContain("Default device voice");
  });
});

describe("the filter still reads its saved choice", () => {
  it("keeps the saved v2 categories", () => {
    expect(readFilter('{"v":2,"enabled":["prompts"]}')).toEqual(["prompts"]);
  });
});
