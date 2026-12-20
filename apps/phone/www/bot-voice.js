/**
 * Voice conversation engine for Iris Bots:
 * - Speech-to-text microphone input (Web Speech API)
 * - Text-to-speech read-aloud (native speechSynthesis, strips markdown for natural speech)
 */

import { isNativeApp, nativeSpeak, nativeStopSpeaking, nativeVoices } from "./native-link.js";
import { backlogCharCount, catchUpRate, trimBacklog } from "./speech-pace.js";
import { dictationActive, startDictation, stopDictation, voiceSupported } from "./voice.js";
import {
  desktopDictationAvailable,
  recordingNow,
  savedMic,
  startDesktopDictation,
  stopDesktopDictation,
} from "./voice-desktop.js";
import {
  deviceOnly,
  rankVoices,
  readTtsSettings,
  speechUrlOk,
  ttsSettingsJson,
  voiceChoices,
} from "./tts-voices.js";

export function hasSpeechInput() {
  return Boolean(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);
}

/** Read-aloud can speak: the browser's voices, or the phone's own engine in the Android app. */
export function hasSpeechOutput() {
  return Boolean(globalThis.speechSynthesis) || isNativeApp();
}

/** Strip markdown formatting so TTS reads cleanly. */
export function cleanForSpeech(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " code block. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*#_~>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1800);
}

let activeAudio = null;
let activeFetch = null;
/** True while the Android app's own engine is speaking. The WebView has no speech synthesis of its own. */
let nativeBusy = false;
/** The phone's voices, loaded once from the native side. Empty outside the Android app. */
let nativeVoiceList = [];
/** Bumped on every stop. Speech started before a bump never plays, and its end never moves the queue on. */
let speechGen = 0;

const TTS_KEY = "iris.ttsSettings";

/** The saved read-aloud settings: quality, voices, and the local server address. Storage blocked gives the defaults. */
export function ttsSettings() {
  let raw = null;
  let legacy = "";
  try {
    raw = globalThis.localStorage?.getItem(TTS_KEY) ?? null;
    legacy = globalThis.localStorage?.getItem("iris.localTtsUrl") || "";
  } catch {
    /* storage unavailable */
  }
  const settings = readTtsSettings(raw, legacy);
  // The Android app speaks with the device's own voices; a neural choice saved on the desktop is not used there.
  return isNativeApp() ? deviceOnly(settings) : settings;
}

/** Saves the read-aloud settings on this device. */
export function saveTtsSettings(settings) {
  try {
    globalThis.localStorage?.setItem(TTS_KEY, ttsSettingsJson(settings));
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
}

/**
 * Loads the Android app's voices into the list deviceVoices() offers. Outside the app this does nothing. The
 * caller repaints the voice list once it resolves.
 */
export async function loadNativeVoices() {
  if (!isNativeApp()) return [];
  const list = await nativeVoices();
  nativeVoiceList = list
    .map((v) => ({ name: String(v?.name || ""), lang: String(v?.lang || "") }))
    .filter((v) => v.name);
  return nativeVoiceList;
}

/**
 * The device voices in the order to offer them: English first, best first, other languages after. In the browser
 * these are the browser's voices; in the Android app they are the phone's. Empty until they have loaded.
 */
export function deviceVoices() {
  const browser = globalThis.speechSynthesis?.getVoices?.() || [];
  return voiceChoices(browser.length ? browser : nativeVoiceList);
}

/** True while something is being spoken, in the Android app or in the browser. */
export function isSpeaking() {
  return nativeBusy || Boolean(globalThis.speechSynthesis?.speaking);
}

/**
 * Speak text aloud with the saved settings. Neural uses the local speech server when one is set and falls back to
 * the device voice if the server fails. onDone runs once the speech ends, or at once when nothing is spoken. A stop
 * (stopSpeaking, or the read-aloud switch turned off) cancels the request in flight and silences anything not yet
 * played, and does not call onDone.
 *
 * onFail("no-server" | "server") runs when Neural was chosen but could not speak, just before the device voice takes
 * over, so the person can be told why the voice changed. onFail("native") runs when the Android app's own engine
 * could not speak at all (no engine, or it failed); there is no voice to fall back to then.
 */
export function speakText(text, { onDone, onFail, rate = 1.0 } = {}) {
  const clean = cleanForSpeech(text);
  if (!clean) {
    onDone?.();
    return false;
  }
  const safeRate = Number.isFinite(rate) ? Math.max(0.5, Math.min(3.0, Number(rate))) : 1.0;
  stopSpeaking();
  const gen = speechGen;
  const current = () => gen === speechGen;
  const done = () => {
    if (current()) onDone?.();
  };
  const settings = ttsSettings();
  if (isNativeApp()) {
    return speakNative(clean, settings, safeRate, { current, done, onFail });
  }
  const url = speechUrlOk(settings.url);
  if (settings.quality === "neural" && !url) {
    onFail?.("no-server");
  }
  if (settings.quality === "neural" && url && typeof fetch === "function" && typeof Audio === "function") {
    const ctrl = new AbortController();
    activeFetch = ctrl;
    const postSpeech = (withSpeed) =>
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: clean,
          voice: settings.neuralVoice,
          response_format: "wav",
          ...(withSpeed && safeRate !== 1 ? { speed: safeRate } : {}),
        }),
        signal: ctrl.signal,
      });
    void postSpeech(true)
      .then(async (res) => {
        if (!res.ok && safeRate !== 1 && (res.status === 400 || res.status === 422)) {
          const retry = await postSpeech(false);
          if (!retry.ok) throw new Error("tts");
          return { blob: await retry.blob(), clientRate: safeRate };
        }
        if (!res.ok) throw new Error("tts");
        const ignored = res.headers?.get?.("x-speech-speed-ignored") === "true";
        return { blob: await res.blob(), clientRate: ignored ? safeRate : 1.0 };
      })
      .then(({ blob, clientRate }) => {
        if (!current()) return undefined;
        const objUrl = URL.createObjectURL(blob);
        const audio = new Audio(objUrl);
        if (clientRate !== 1.0) audio.playbackRate = clientRate;
        activeAudio = audio;
        audio.onended = () => {
          URL.revokeObjectURL(objUrl);
          if (activeAudio === audio) activeAudio = null;
          done();
        };
        audio.onerror = () => done();
        return audio.play();
      })
      .catch(() => {
        // A stop is not a failure, so the device voice does not take over from it.
        if (current()) {
          onFail?.("server");
          speakBrowser(clean, settings.deviceVoice, done, safeRate);
        }
      });
    return true;
  }
  return speakBrowser(clean, settings.deviceVoice, done, safeRate);
}

/**
 * Speaks through the Android app's engine on the chosen channel. A stop bumps the generation, so a stopped
 * utterance never calls done. A failure is reported, then the queue moves on.
 */
function speakNative(clean, settings, rate, { current, done, onFail }) {
  nativeBusy = true;
  nativeSpeak({
    text: clean,
    channel: settings.channel,
    voice: settings.deviceVoice,
    ...(rate !== 1 ? { rate } : {}),
  })
    .then(() => {
      // A stop from this page bumps the generation first, so only a stop the phone made itself gets here.
      if (!current()) return;
      nativeBusy = false;
      done();
    })
    .catch(() => {
      if (!current()) return;
      nativeBusy = false;
      onFail?.("native");
      done();
    });
  return true;
}

function speakBrowser(clean, voiceName = "", onDone, rate = 1.0) {
  const synth = globalThis.speechSynthesis;
  if (!synth) {
    onDone?.();
    return false;
  }
  try {
    synth.cancel();
    const utt = new SpeechSynthesisUtterance(clean);
    utt.rate = rate;
    utt.onend = () => onDone?.();
    utt.onerror = () => onDone?.();
    const voices = synth.getVoices?.() || [];
    const chosen =
      voices.find((v) => v.name === voiceName) || voices.find((v) => v.name === rankVoices(voices)[0]?.name);
    if (chosen) utt.voice = chosen;
    synth.speak(utt);
    return true;
  } catch {
    onDone?.();
    return false;
  }
}

/**
 * Reads lines one after another, so a spoken line never talks over the one before it. clear() drops the lines
 * still waiting and stops the speech now. When `catchUp()` returns true, trims runaway backlogs and adjusts
 * playback rate (1x..3x) based on waiting characters.
 */
export function createSpeechQueue({ catchUp = () => false } = {}) {
  const waiting = [];
  let busy = false;
  const next = () => {
    if (busy || waiting.length === 0) return;
    if (catchUp()) {
      const trimmed = trimBacklog(waiting);
      waiting.splice(0, waiting.length, ...trimmed);
    }
    const line = waiting.shift();
    if (line === undefined) return;
    const rate = catchUp() ? catchUpRate(backlogCharCount(waiting)) : 1.0;
    busy = true;
    const started = speakText(line, {
      rate,
      onDone: () => {
        busy = false;
        next();
      },
    });
    if (!started) {
      busy = false;
      next();
    }
  };
  return {
    add(text) {
      const clean = cleanForSpeech(text);
      if (!clean) return;
      waiting.push(clean);
      next();
    },
    clear() {
      waiting.length = 0;
      busy = false;
      stopSpeaking();
    },
  };
}

export function stopSpeaking() {
  speechGen += 1;
  nativeBusy = false;
  nativeStopSpeaking();
  try {
    activeFetch?.abort();
  } catch {
    /* ignore */
  }
  activeFetch = null;
  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
    globalThis.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
}

/**
 * Toggle microphone dictation for a bot. It uses the same engine as the coding chat's Dictate button (voice.js):
 * the Android app's recognizer, the desktop app's chosen microphone, or the browser's speech recognition.
 * Calls onTranscript(text, isFinal), onState(listening) and onError(message). Returns false only when listening could
 * not start; a tap that stops listening returns true.
 */
export function toggleBotMic({ onTranscript, onState, onError } = {}) {
  if (desktopDictationAvailable()) return toggleDesktopMic({ onTranscript, onState, onError });
  // A tap while listening stops it. That is handled, not a failure, so the caller must not report it.
  if (dictationActive()) {
    stopDictation();
    return true;
  }
  if (!voiceSupported()) {
    onError?.("Voice input is not supported in this browser.");
    return false;
  }
  stopSpeaking();
  let heard = "";
  onState?.(true);
  void startDictation({
    onPartial: (text) => {
      heard = text;
      onTranscript?.(text.trim(), false);
    },
    onFinal: (text) => {
      const last = (text || heard).trim();
      if (last) onTranscript?.(last, true);
    },
    onError: (msg) => onError?.(msg),
  }).finally(() => onState?.(false));
  return true;
}

/** The desktop app's dictation: a tap starts the chosen microphone, a second tap recognizes what it heard. */
function toggleDesktopMic({ onTranscript, onState, onError }) {
  if (recordingNow()) {
    void stopDesktopDictation()
      .then((text) => {
        if (text?.trim()) onTranscript?.(text.trim(), true);
      })
      .catch((err) => onError?.(String(err?.message || err)))
      .finally(() => onState?.(false));
    return true;
  }
  stopSpeaking();
  onState?.(true);
  startDesktopDictation({ deviceId: savedMic()?.id || null }).catch((err) => {
    onState?.(false);
    onError?.(String(err?.message || err));
  });
  return true;
}
