import { describe, expect, it } from "vitest";
import {
  CHANNELS,
  DEFAULT_CHANNEL,
  DEFAULT_NEURAL_VOICE,
  NEURAL_VOICES,
  accentChoices,
  deviceOnly,
  languageChoices,
  rankVoices,
  readTtsSettings,
  resolveDevicePick,
  speechUrlOk,
  ttsSettingsJson,
  voiceChoices,
  voicesIn,
} from "../www/tts-voices.js";

describe("rankVoices", () => {
  it("puts a natural English voice before a plain one", () => {
    const ranked = rankVoices([
      { name: "Microsoft David", lang: "en-US" },
      { name: "Microsoft Aria Online (Natural)", lang: "en-US" },
      { name: "Google Deutsch", lang: "de-DE" },
    ]);
    expect(ranked[0]?.name).toBe("Microsoft Aria Online (Natural)");
    expect(ranked.map((v) => v.name)).not.toContain("");
  });

  it("keeps English voices and drops others when English is there", () => {
    const ranked = rankVoices([
      { name: "Google Deutsch", lang: "de-DE" },
      { name: "Samantha", lang: "en-US" },
    ]);
    expect(ranked.map((v) => v.name)).toEqual(["Samantha"]);
  });

  it("gives an empty list for no voices", () => {
    expect(rankVoices(undefined)).toEqual([]);
    expect(rankVoices([])).toEqual([]);
  });
});

describe("readTtsSettings", () => {
  it("is device voice with no saved settings and no server", () => {
    expect(readTtsSettings(null)).toEqual({
      quality: "device",
      neuralVoice: DEFAULT_NEURAL_VOICE,
      deviceLang: "",
      deviceAccent: "",
      deviceVoice: "",
      url: "",
      channel: "media",
    });
  });

  it("keeps neural as the default when a server address was already saved", () => {
    expect(readTtsSettings(null, "http://127.0.0.1:8880/v1/audio/speech").quality).toBe("neural");
  });

  it("reads a saved voice and quality, and refuses a voice it does not know", () => {
    const s = readTtsSettings(
      JSON.stringify({
        quality: "neural",
        neuralVoice: "am_adam",
        deviceVoice: "Aria",
        url: "http://x",
      }),
    );
    expect(s).toEqual({
      quality: "neural",
      neuralVoice: "am_adam",
      deviceLang: "",
      deviceAccent: "",
      deviceVoice: "Aria",
      url: "http://x",
      channel: "media",
    });
    expect(readTtsSettings(JSON.stringify({ neuralVoice: "nope" })).neuralVoice).toBe(
      DEFAULT_NEURAL_VOICE,
    );
  });

  it("gives the defaults for a value that is not JSON", () => {
    expect(readTtsSettings("{not json").quality).toBe("device");
  });
});

describe("ttsSettingsJson", () => {
  it("round-trips the settings a person chose", () => {
    const json = ttsSettingsJson({
      quality: "neural",
      neuralVoice: "bm_george",
      deviceVoice: "",
      url: " http://x ",
    });
    expect(readTtsSettings(json)).toEqual({
      quality: "neural",
      neuralVoice: "bm_george",
      deviceLang: "",
      deviceAccent: "",
      deviceVoice: "",
      url: "http://x",
      channel: "media",
    });
  });

  it("keeps the audio channel a person chose", () => {
    const json = ttsSettingsJson({
      quality: "device",
      neuralVoice: "",
      deviceVoice: "",
      channel: "alarm",
    });
    expect(readTtsSettings(json).channel).toBe("alarm");
  });

  it("writes only the known voices", () => {
    const json = JSON.parse(
      ttsSettingsJson({ quality: "device", neuralVoice: "bogus", deviceVoice: "" }),
    );
    expect(json.neuralVoice).toBe(DEFAULT_NEURAL_VOICE);
  });
});

describe("audio channels", () => {
  it("offers media, notification, alarm and accessibility, media first", () => {
    expect(CHANNELS.map((c) => c.id)).toEqual(["media", "notification", "alarm", "accessibility"]);
    expect(DEFAULT_CHANNEL).toBe("media");
  });

  it("refuses a channel it does not know and uses media", () => {
    expect(readTtsSettings(JSON.stringify({ channel: "ringtone" })).channel).toBe("media");
    expect(readTtsSettings(null).channel).toBe("media");
  });

  it("writes an unknown channel as media", () => {
    const json = JSON.parse(ttsSettingsJson({ quality: "device", channel: "bogus" }));
    expect(json.channel).toBe("media");
  });
});

describe("the device voice picker: language, accent, voice", () => {
  const VOICES = [
    { name: "Aria", lang: "en-US" },
    { name: "Daniel", lang: "en-GB" },
    { name: "Karen", lang: "en-AU" },
    { name: "Anna", lang: "de-DE" },
    { name: "Jorge", lang: "es-ES" },
    { name: "Juan", lang: "es-MX" },
    { name: "Zira", lang: "en-US" },
  ];

  it("keeps the other languages, English first", () => {
    expect(voiceChoices(VOICES).map((v) => v.lang)[0]).toBe("en-US");
    expect(languageChoices(VOICES).map((l) => l.code)).toEqual(["en", "de", "es"]);
    expect(languageChoices(VOICES)[0]?.label).toBe("English");
  });

  it("lists the accents of a language with readable names", () => {
    expect(accentChoices(VOICES, "en").map((a) => a.code)).toEqual(["US", "GB", "AU"]);
    expect(accentChoices(VOICES, "en")[1]?.label).toBe("United Kingdom");
    expect(accentChoices(VOICES, "es").map((a) => a.code)).toEqual(["ES", "MX"]);
  });

  it("gives a voice with no region its own Standard accent", () => {
    const plain = [
      { name: "Plain", lang: "en" },
      { name: "Aria", lang: "en-US" },
    ];
    const accents = accentChoices(plain, "en");
    expect(accents.map((a) => a.label)).toEqual(["United States", "Standard"]);
    expect(voicesIn(plain, "en", "STD").map((v) => v.name)).toEqual(["Plain"]);
  });

  it("lists the voices of one language and accent", () => {
    expect(voicesIn(VOICES, "en", "US").map((v) => v.name)).toEqual(["Aria", "Zira"]);
  });

  it("starts at English, its first accent and the best voice when nothing is saved", () => {
    expect(resolveDevicePick(VOICES, {})).toEqual({
      deviceLang: "en",
      deviceAccent: "US",
      deviceVoice: "Aria",
    });
  });

  it("keeps a saved language, accent and voice", () => {
    expect(
      resolveDevicePick(VOICES, { deviceLang: "es", deviceAccent: "MX", deviceVoice: "Juan" }),
    ).toEqual({ deviceLang: "es", deviceAccent: "MX", deviceVoice: "Juan" });
  });

  it("starts a new language at its first accent and voice", () => {
    expect(
      resolveDevicePick(VOICES, {
        deviceLang: "es",
        deviceAccent: null,
        deviceVoice: "Aria",
      }),
    ).toEqual({ deviceLang: "es", deviceAccent: "ES", deviceVoice: "Jorge" });
  });

  it("moves to the first voice when the saved one is not in the accent", () => {
    expect(
      resolveDevicePick(VOICES, { deviceLang: "en", deviceAccent: "GB", deviceVoice: "Aria" }),
    ).toEqual({ deviceLang: "en", deviceAccent: "GB", deviceVoice: "Daniel" });
  });

  it("reads the language and accent from a saved voice when they are not saved", () => {
    expect(resolveDevicePick(VOICES, { deviceVoice: "Anna" })).toEqual({
      deviceLang: "de",
      deviceAccent: "DE",
      deviceVoice: "Anna",
    });
  });

  it("gives empty values when the device has no voices yet", () => {
    expect(resolveDevicePick([], {})).toEqual({
      deviceLang: "",
      deviceAccent: "",
      deviceVoice: "",
    });
  });
});

describe("speechUrlOk", () => {
  it("accepts a web address only", () => {
    expect(speechUrlOk("http://127.0.0.1:8880/v1/audio/speech")).toBe(
      "http://127.0.0.1:8880/v1/audio/speech",
    );
    expect(speechUrlOk("file:///etc/passwd")).toBe("");
    expect(speechUrlOk("not a url")).toBe("");
    expect(speechUrlOk("")).toBe("");
  });
});

describe("neural voices", () => {
  it("has unique ids", () => {
    const ids = NEURAL_VOICES.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("withNeuralDefaults", () => {
  it("fills in the local Kokoro address when Neural is chosen with no address", async () => {
    const { withNeuralDefaults, LOCAL_SPEECH_URL } = await import("../www/tts-voices.js");
    const out = withNeuralDefaults({
      quality: "neural",
      neuralVoice: "af_heart",
      deviceVoice: "",
      url: "",
    });
    expect(out.url).toBe(LOCAL_SPEECH_URL);
    expect(LOCAL_SPEECH_URL).toBe("http://127.0.0.1:8880/v1/audio/speech");
  });

  it("keeps an address already saved, and leaves the device choice alone", async () => {
    const { withNeuralDefaults } = await import("../www/tts-voices.js");
    const kept = withNeuralDefaults({
      quality: "neural",
      url: "http://127.0.0.1:9000/v1/audio/speech",
    });
    expect(kept.url).toBe("http://127.0.0.1:9000/v1/audio/speech");
    const device = withNeuralDefaults({ quality: "device", url: "" });
    expect(device.url).toBe("");
  });
});

describe("deviceOnly (the Android app)", () => {
  it("switches neural to device and keeps the voices and address", () => {
    const out = deviceOnly({
      quality: "neural",
      neuralVoice: "am_adam",
      deviceVoice: "Aria",
      url: "http://127.0.0.1:8880/v1/audio/speech",
    });
    expect(out).toEqual({
      quality: "device",
      neuralVoice: "am_adam",
      deviceVoice: "Aria",
      url: "http://127.0.0.1:8880/v1/audio/speech",
    });
  });

  it("leaves device settings as they are", () => {
    const device = { quality: "device", neuralVoice: "af_heart", deviceVoice: "", url: "" };
    expect(deviceOnly(device)).toEqual(device);
  });
});
