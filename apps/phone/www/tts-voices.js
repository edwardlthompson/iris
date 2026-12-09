/**
 * The read-aloud voices and their settings. Pure (no DOM, no speech API), so the ranking and the saved-settings
 * rules can be tested in node. The engine that speaks is bot-voice.js; this file only says which voice and quality.
 */

/**
 * Voices of a local neural server that speaks the OpenAI-style /v1/audio/speech route (Kokoro-FastAPI, for one).
 * The ids are the names those servers use. The labels are for people.
 */
export const NEURAL_VOICES = [
  { id: "af_heart", label: "Heart · US female" },
  { id: "af_bella", label: "Bella · US female" },
  { id: "af_nicole", label: "Nicole · US female" },
  { id: "af_sky", label: "Sky · US female" },
  { id: "am_adam", label: "Adam · US male" },
  { id: "am_michael", label: "Michael · US male" },
  { id: "bf_emma", label: "Emma · UK female" },
  { id: "bm_george", label: "George · UK male" },
];

export const DEFAULT_NEURAL_VOICE = "af_heart";

/** Quality choices. "device" uses the browser or OS voices; "neural" needs a local server address. */
export const QUALITIES = [
  { id: "device", label: "Device voice" },
  { id: "neural", label: "Neural (local server)" },
];

/**
 * The audio channels a phone's own voice can speak on. The ids are the names the native speaker maps to Android's
 * audio usages. Media is the default: it plays even when the ringer is off.
 */
export const CHANNELS = [
  { id: "media", label: "Media" },
  { id: "notification", label: "Notification" },
  { id: "alarm", label: "Alarm" },
  { id: "accessibility", label: "Accessibility" },
];

export const DEFAULT_CHANNEL = "media";

/** A score for how natural a device voice sounds. Higher reads better. Used to put the best voice first. */
function voiceScore(v) {
  const name = String(v?.name || "");
  const lang = String(v?.lang || "");
  let score = 0;
  if (/natural|neural/i.test(name)) score += 6;
  if (/online/i.test(name)) score += 3;
  if (/premium|enhanced|studio/i.test(name)) score += 4;
  if (
    /aria|jenny|guy|ava|emma|andrew|brian|christopher|michelle|google us english|samantha/i.test(
      name,
    )
  )
    score += 2;
  if (/^en-US/i.test(lang)) score += 2;
  else if (/^en/i.test(lang)) score += 1;
  return score;
}

/** The device voices, English first, best-sounding first. Ties keep the order the device gave. */
export function rankVoices(voices) {
  const list = Array.isArray(voices) ? voices.filter((v) => v && v.name) : [];
  const english = list.filter((v) => /^en/i.test(String(v.lang || "")));
  const pool = english.length ? english : list;
  return pool
    .map((v, i) => ({ name: String(v.name), lang: String(v.lang || ""), score: voiceScore(v), i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ name, lang }) => ({ name, lang }));
}

/**
 * Every device voice, English first, best-sounding first within each group. Unlike rankVoices this keeps the
 * other languages, so the Language dropdown can offer them.
 */
export function voiceChoices(voices) {
  const list = Array.isArray(voices) ? voices.filter((v) => v && v.name) : [];
  return list
    .map((v, i) => ({
      name: String(v.name),
      lang: String(v.lang || ""),
      score: voiceScore(v),
      english: /^en/i.test(String(v.lang || "")),
      i,
    }))
    .sort((a, b) => Number(b.english) - Number(a.english) || b.score - a.score || a.i - b.i)
    .map(({ name, lang }) => ({ name, lang }));
}

/** The language and region of a tag such as "en-US" or "en_GB". The region is "" when the tag has none. */
export function langParts(tag) {
  const parts = String(tag || "")
    .replace(/_/g, "-")
    .split("-");
  const language = String(parts[0] || "").toLowerCase();
  const region = parts.slice(1).find((p) => /^[A-Za-z]{2}$/.test(p)) || "";
  return { language, region: region.toUpperCase() };
}

/** The accent code of a voice: its region, or "STD" when it has none, so an empty value always means "not chosen". */
function accentOf(lang) {
  return langParts(lang).region || "STD";
}

/** The language code of a voice. Voices with no language are grouped under "und". */
function languageOf(lang) {
  return langParts(lang).language || "und";
}

/** A name for a language, region or the unknown group, in English. Falls back to the code. */
function nameOf(type, code) {
  if (type === "language" && code === "und") return "Unknown language";
  try {
    const names =
      typeof Intl !== "undefined" && Intl.DisplayNames
        ? new Intl.DisplayNames(["en"], { type })
        : null;
    return names?.of(code) || code;
  } catch {
    return code;
  }
}

/** The languages the device has voices for, English first, each once. */
export function languageChoices(voices) {
  const seen = new Map();
  for (const v of voiceChoices(voices)) {
    const code = languageOf(v.lang);
    if (!seen.has(code)) seen.set(code, { code, label: nameOf("language", code) });
  }
  return [...seen.values()];
}

/** The accents (regions) of one language. A voice with no region is "Standard". */
export function accentChoices(voices, language) {
  const seen = new Map();
  for (const v of voiceChoices(voices)) {
    const p = langParts(v.lang);
    const code = accentOf(v.lang);
    if ((p.language || "und") !== language || seen.has(code)) continue;
    seen.set(code, { code, label: code === "STD" ? "Standard" : nameOf("region", code) });
  }
  return [...seen.values()];
}

/** The voices of one language and accent, in their order. */
export function voicesIn(voices, language, accent) {
  return voiceChoices(voices).filter((v) => {
    const p = langParts(v.lang);
    return (p.language || "und") === language && accentOf(v.lang) === accent;
  });
}

/**
 * The language, accent and voice to show. Each keeps the saved choice when the device still has it. A language
 * with no saved accent starts at its first accent. Returns the three values to save, or empty strings when the
 * device has no voices yet.
 */
export function resolveDevicePick(voices, settings = {}) {
  const all = voiceChoices(voices);
  if (!all.length) return { deviceLang: "", deviceAccent: "", deviceVoice: "" };
  const langs = languageChoices(all);
  const saved = all.find((v) => v.name === settings.deviceVoice);
  const savedParts = saved ? langParts(saved.lang) : null;
  const savedLang = savedParts ? savedParts.language || "und" : "";
  const deviceLang = langs.some((l) => l.code === settings.deviceLang)
    ? settings.deviceLang
    : langs.some((l) => l.code === savedLang)
      ? savedLang
      : langs[0].code;
  const accents = accentChoices(all, deviceLang);
  const deviceAccent =
    typeof settings.deviceAccent === "string" &&
    accents.some((a) => a.code === settings.deviceAccent)
      ? settings.deviceAccent
      : saved && savedLang === deviceLang && accents.some((a) => a.code === accentOf(saved.lang))
        ? accentOf(saved.lang)
        : accents[0].code;
  const inList = voicesIn(all, deviceLang, deviceAccent);
  const deviceVoice = inList.some((v) => v.name === settings.deviceVoice)
    ? settings.deviceVoice
    : inList[0].name;
  return { deviceLang, deviceAccent, deviceVoice };
}

/**
 * The saved read-aloud settings. A saved local server address makes neural the default, as it always did.
 * A value that cannot be read gives the defaults.
 */
export function readTtsSettings(raw, legacyUrl = "") {
  let saved = {};
  try {
    const parsed = JSON.parse(String(raw ?? "null"));
    if (parsed && typeof parsed === "object") saved = parsed;
  } catch {
    saved = {};
  }
  const url =
    typeof saved.url === "string" && saved.url.trim()
      ? saved.url.trim()
      : String(legacyUrl || "").trim();
  const quality =
    saved.quality === "device" || saved.quality === "neural"
      ? saved.quality
      : url
        ? "neural"
        : "device";
  const neuralVoice = NEURAL_VOICES.some((v) => v.id === saved.neuralVoice)
    ? saved.neuralVoice
    : DEFAULT_NEURAL_VOICE;
  const deviceVoice = typeof saved.deviceVoice === "string" ? saved.deviceVoice : "";
  const deviceLang = typeof saved.deviceLang === "string" ? saved.deviceLang : "";
  const deviceAccent = typeof saved.deviceAccent === "string" ? saved.deviceAccent : "";
  const channel = CHANNELS.some((c) => c.id === saved.channel) ? saved.channel : DEFAULT_CHANNEL;
  return { quality, neuralVoice, deviceLang, deviceAccent, deviceVoice, url, channel };
}

/** Only the settings a person chose are written, so a later default still applies. */
export function ttsSettingsJson(settings) {
  return JSON.stringify({
    quality: settings.quality === "neural" ? "neural" : "device",
    neuralVoice: NEURAL_VOICES.some((v) => v.id === settings.neuralVoice)
      ? settings.neuralVoice
      : DEFAULT_NEURAL_VOICE,
    deviceLang: String(settings.deviceLang || ""),
    deviceAccent: String(settings.deviceAccent || ""),
    deviceVoice: String(settings.deviceVoice || ""),
    url: String(settings.url || "").trim(),
    channel: CHANNELS.some((c) => c.id === settings.channel) ? settings.channel : DEFAULT_CHANNEL,
  });
}

/** Where the Kokoro server the host installs answers on this computer. Filled in when Neural is picked with no address. */
export const LOCAL_SPEECH_URL = "http://127.0.0.1:8880/v1/audio/speech";

/**
 * The settings with the local server address filled in when Neural is chosen and no address is saved. Any other
 * choice, or an address already set, is returned as it was.
 */
export function withNeuralDefaults(settings) {
  if (settings?.quality !== "neural" || speechUrlOk(settings.url)) return settings;
  return { ...settings, url: LOCAL_SPEECH_URL };
}

/**
 * On the Android app the device's own speech is used and neural voices are not offered. The desktop keeps both.
 * This only changes the quality; the chosen voices and the address are left as they are.
 */
export function deviceOnly(settings) {
  return { ...settings, quality: "device" };
}

/** The address of a local speech server, or "" when it is not a web address. */
export function speechUrlOk(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? s : "";
  } catch {
    return "";
  }
}
