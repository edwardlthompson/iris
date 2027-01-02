/**
 * Voice conversation engine for Iris Bots:
 * - Speech-to-text microphone input (Web Speech API)
 * - Text-to-speech read-aloud (native speechSynthesis, strips markdown for natural speech)
 */

import {
  isAndroidSpeech,
  isNativeApp,
  nativeSpeak,
  nativeStopSpeaking,
  nativeVoices,
  syncNativeBriefingTtsPrefs,
} from "./native-link.js";
import {
  clientRateFor,
  DEVICE_MS_PER_CHAR,
  deviceRate,
  displayMs,
  fitRate,
  learnMsPerChar,
  NEURAL_SERVER_SPEED_MAX,
  paceTargetMs,
  pieceDisplayMs,
  speechPieces,
  splitNeuralRate,
  trimBacklog,
  wavDurationMs,
} from "./speech-pace.js";
import { KEEP_UP_CPS } from "./stream-reveal.js";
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
/** The request for the next queued line, made while the current one plays. A stop aborts it. */
let activePrefetch = null;
/** True while the Android app's own engine is speaking. The WebView has no speech synthesis of its own. */
let nativeBusy = false;
/** The phone's voices, loaded once from the native side. Empty outside the Android app. */
let nativeVoiceList = [];
/** Bumped on every stop. Speech started before a bump never plays, and its end never moves the queue on. */
let speechGen = 0;

const TTS_KEY = "iris.ttsSettings";
/** Shared read-aloud toggle key in localStorage (used by Live view, News Bot, and Personal Assistant). */
export const TTS_ON_KEY = "iris.liveTts";
/** Persists the last spoken briefing script key per bot ID so each bot's script plays once. */
export const NEWS_SPEECH_SEEN_KEY = "iris.newsSpeechSeen";
const NEWS_BOT_RE = /\bnews\s*bot\b/i;
const BRIEFING_SPEECH_BOT_RE = /\b(?:news\s*bot|personal\s*assistant)\b/i;
let briefingQueue = null;

/** Whether a bot or bot name refers to the News Bot. */
export function isNewsBot(botOrName) {
  const name = typeof botOrName === "string" ? botOrName : botOrName?.name;
  return NEWS_BOT_RE.test(String(name || ""));
}

/** Whether a bot or bot name gets automatic spoken briefings (News Bot or Personal Assistant). */
export function isBriefingSpeechBot(botOrName) {
  const name = typeof botOrName === "string" ? botOrName : botOrName?.name;
  return BRIEFING_SPEECH_BOT_RE.test(String(name || ""));
}

/**
 * Whether read-aloud is enabled for a bot. Explicit "on" / "off" in TTS_ON_KEY always wins.
 * When unset on this device, read-aloud defaults ON for News Bot and Personal Assistant only,
 * and OFF for all other bots.
 */
export function readAloudOnForBot(botOrName, storage = globalThis.localStorage) {
  let raw = null;
  try {
    raw = storage?.getItem(TTS_ON_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw === "on") return true;
  if (raw === "off") return false;
  return isBriefingSpeechBot(botOrName);
}

/** Whether a thread entry is a speech-tagged briefing script. */
export function isSpeechEntry(entry) {
  return Boolean(
    entry && (entry.kind === "speech" || entry.speech === true) && String(entry.text || "").trim(),
  );
}

/** Returns the newest speech-tagged entry in a bot thread, or null when none exists. */
export function latestSpeechEntry(entries) {
  if (!Array.isArray(entries)) return null;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (isSpeechEntry(entries[i])) return entries[i];
  }
  return null;
}

/** Stable identifier for a speech script entry so each script is spoken at most once. */
export function newsSpeechEntryKey(botId, entry) {
  const ts = entry?.at ?? entry?.ts ?? "";
  return `${String(botId || "")}:${ts}:${String(entry?.text || "").trim().slice(0, 80)}`;
}

function readSeenBriefingMap(storage) {
  let raw = null;
  try {
    raw = storage?.getItem(NEWS_SPEECH_SEEN_KEY) ?? null;
  } catch {
    return {};
  }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
    /* legacy single-string format */
  }
  const idx = raw.indexOf(":");
  if (idx > 0) return { [raw.slice(0, idx)]: raw };
  return {};
}

function writeSeenBriefingKey(storage, botId, key) {
  const map = readSeenBriefingMap(storage);
  map[String(botId || "default")] = key;
  try {
    storage?.setItem(NEWS_SPEECH_SEEN_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage errors */
  }
}

/**
 * When the app opens and a briefing bot's latest thread (News Bot or Personal Assistant)
 * contains an unread speech script, speak it once if read-aloud is enabled for that bot.
 * Uses the shared speech queue by default so News Bot and Personal Assistant never cut each other off.
 */
export function maybeSpeakUnreadBriefingSpeech({
  botId,
  botName,
  entries,
  storage = globalThis.localStorage,
  speak,
} = {}) {
  if (!isBriefingSpeechBot(botName)) return { spoke: false, reason: "not_briefing_bot" };
  if (!readAloudOnForBot(botName, storage)) return { spoke: false, reason: "read_aloud_off" };
  const entry = latestSpeechEntry(entries);
  if (!entry) return { spoke: false, reason: "no_speech_script" };
  const key = newsSpeechEntryKey(botId, entry);
  const seenMap = readSeenBriefingMap(storage);
  if (seenMap[String(botId || "default")] === key) return { spoke: false, reason: "already_spoken" };
  const text = String(entry.text).trim();
  if (speak) {
    const started = speak(text);
    if (started === false) return { spoke: false, reason: "speech_unavailable" };
  } else {
    if (!hasSpeechOutput()) return { spoke: false, reason: "speech_unavailable" };
    if (!briefingQueue) briefingQueue = createSpeechQueue();
    briefingQueue.add(text);
  }
  writeSeenBriefingKey(storage, botId, key);
  return { spoke: true, key, text };
}

/** Backwards-compatible alias for News Bot callers/tests. */
export const maybeSpeakUnreadNewsSpeech = maybeSpeakUnreadBriefingSpeech;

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
  return isAndroidSpeech() ? deviceOnly(settings) : settings;
}

/** Saves the read-aloud settings on this device. */
export function saveTtsSettings(settings) {
  try {
    globalThis.localStorage?.setItem(TTS_KEY, ttsSettingsJson(settings));
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
  syncNativeBriefingTtsPrefs({
    channel: settings?.channel || "media",
    voice: settings?.deviceVoice || "",
  });
}

/**
 * Loads the Android app's voices into the list deviceVoices() offers. Outside the app this does nothing. The
 * caller repaints the voice list once it resolves.
 */
export async function loadNativeVoices() {
  if (!isAndroidSpeech()) return [];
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
export function speakText(text, { onDone, onFail, onStart, rate = 1.0, pace = null } = {}) {
  const clean = cleanForSpeech(text);
  if (!clean) {
    onDone?.();
    return false;
  }
  const safeRate = Number.isFinite(rate) ? Math.max(0.5, Math.min(3.0, Number(rate))) : 1.0;
  stopSpeaking();
  const gen = speechGen;
  const current = () => gen === speechGen;
  // A device voice reports how long the line took and the rate it spoke at, so the queue can learn its speed.
  const done = (...args) => {
    if (current()) onDone?.(...args);
  };
  // The line has begun to be heard: a clip or an utterance is playing. A stopped line never reports it.
  const started = () => {
    if (current()) onStart?.();
  };
  const settings = ttsSettings();
  // Paced speech gives a device voice the rate that makes this line take its display time.
  const voiceRate = pace ? deviceRate(clean.length, pace.targetMs(), pace.msPerChar) : safeRate;
  if (isAndroidSpeech()) {
    return speakNative(clean, settings, voiceRate, { current, done, onFail, onStart: started });
  }
  const url = speechUrlOk(settings.url);
  if (settings.quality === "neural" && !url) {
    onFail?.("no-server");
  }
  if (neuralReady(settings)) {
    const ctrl = new AbortController();
    activeFetch = ctrl;
    // Paced speech asks the server for its fastest voice; the clip's own length then sets the rate on the element.
    requestNeural(clean, pace ? NEURAL_SERVER_SPEED_MAX : safeRate, settings, ctrl.signal)
      .then(({ blob, appliedSpeed }) => {
        if (!current()) return undefined;
        if (pace) return playFitted(blob, pace.targetMs(), done, started);
        return playClip(blob, clientRateFor(safeRate, appliedSpeed), done, started);
      })
      .catch(() => {
        // A stop is not a failure, so the device voice does not take over from it.
        if (current()) {
          onFail?.("server");
          speakBrowser(clean, settings.deviceVoice, done, voiceRate, started);
        }
      });
    return true;
  }
  return speakBrowser(clean, settings.deviceVoice, done, voiceRate, started);
}

/** Neural read-aloud is on, has a server address, and this page can fetch and play a clip. */
function neuralReady(settings) {
  return (
    settings.quality === "neural" &&
    Boolean(speechUrlOk(settings.url)) &&
    typeof fetch === "function" &&
    typeof Audio === "function"
  );
}

/**
 * Asks the local server for one line's clip, sped up as far as the server allows at the rate asked for now. It returns the
 * speed the clip really has (appliedSpeed), so the audio element can add the rest of the rate when the line plays. A server
 * that rejects the speed is asked again at 1x, and one that ignores it made its clip at 1x.
 */
function requestNeural(clean, rate, settings, signal) {
  const url = speechUrlOk(settings.url);
  const { serverSpeed } = splitNeuralRate(rate);
  const post = (withSpeed) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: clean,
        voice: settings.neuralVoice,
        response_format: "wav",
        ...(withSpeed && serverSpeed !== 1 ? { speed: serverSpeed } : {}),
      }),
      signal,
    });
  return post(true).then(async (res) => {
    if (!res.ok && serverSpeed !== 1 && (res.status === 400 || res.status === 422)) {
      const retry = await post(false);
      if (!retry.ok) throw new Error("tts");
      return { blob: await retry.blob(), appliedSpeed: 1 };
    }
    if (!res.ok) throw new Error("tts");
    const ignored = res.headers?.get?.("x-speech-speed-ignored") === "true";
    return { blob: await res.blob(), appliedSpeed: ignored ? 1 : serverSpeed };
  });
}

/** Plays one clip on an audio element at the given rate. onDone runs when it ends. Returns play()'s promise. */
function playClip(blob, clientRate, onDone, onStart = null) {
  const objUrl = URL.createObjectURL(blob);
  const audio = new Audio(objUrl);
  if (clientRate !== 1.0) audio.playbackRate = clientRate;
  activeAudio = audio;
  audio.onended = () => {
    URL.revokeObjectURL(objUrl);
    if (activeAudio === audio) activeAudio = null;
    onDone();
  };
  audio.onerror = () => onDone();
  const playing = audio.play();
  // The clip is playing once play() resolves: the line has begun to be heard.
  if (onStart) Promise.resolve(playing).then(() => onStart(), () => undefined);
  return playing;
}

/**
 * Asks for a line's clip before its turn, so it is ready when the line before it ends. The handle is played by the queue,
 * or dropped when the queue is cleared or the line is trimmed away first.
 */
function prefetchNeural(line, rate, settings) {
  const ctrl = new AbortController();
  activePrefetch = ctrl;
  const gen = speechGen;
  const ready = requestNeural(line, rate, settings, ctrl.signal).then(
    (clip) => ({ ok: true, clip }),
    () => ({ ok: false }),
  );
  return { line, gen, ctrl, settings, ready };
}

/**
 * Plays a clip that was asked for ahead, at the rate its own turn calls for now: keep-up may have raised or lowered the rate
 * since the clip was asked for. A stop since then silences it; a clip the server could not make goes to the device voice.
 */
function playPrefetched(pre, rate, onDone, pace = null, onStart = null) {
  const current = () => pre.gen === speechGen;
  const done = (...args) => {
    if (current()) onDone(...args);
  };
  pre.ready
    .then((res) => {
      if (!current()) return undefined;
      if (!res.ok) throw new Error("tts");
      // Paced speech fits the clip to its line's time as the line starts, not as the clip was asked for.
      if (pace) return playFitted(res.clip.blob, pace.targetMs(), done, onStart);
      return playClip(res.clip.blob, clientRateFor(rate, res.clip.appliedSpeed), done, onStart);
    })
    .catch(() => {
      if (current()) {
        const voiceRate = pace ? deviceRate(pre.line.length, pace.targetMs(), pace.msPerChar) : rate;
        speakBrowser(pre.line, pre.settings.deviceVoice, done, voiceRate, onStart);
      }
    });
  return true;
}

/**
 * Plays a clip so that it lasts `targetMs`, whatever speed the server made it at: its length is read from its WAV header,
 * and the element is set to the rate that fits it. A clip whose header cannot be read plays at 1x.
 */
async function playFitted(blob, targetMs, onDone, onStart = null) {
  const clipMs = wavDurationMs(await blob.arrayBuffer());
  return playClip(blob, clipMs ? fitRate(clipMs, targetMs) : 1.0, onDone, onStart);
}

/**
 * Speaks through the Android app's engine on the chosen channel. A stop bumps the generation, so a stopped
 * utterance never calls done. A failure is reported, then the queue moves on.
 */
function speakNative(clean, settings, rate, { current, done, onFail, onStart = null }) {
  nativeBusy = true;
  const started = Date.now();
  nativeSpeak({
    text: clean,
    channel: settings.channel,
    voice: settings.deviceVoice,
    ...(rate !== 1 ? { rate } : {}),
    onStart,
  })
    .then(() => {
      // A stop from this page bumps the generation first, so only a stop the phone made itself gets here.
      if (!current()) return;
      nativeBusy = false;
      done(Date.now() - started, rate);
    })
    .catch(() => {
      if (!current()) return;
      nativeBusy = false;
      onFail?.("native");
      done();
    });
  return true;
}

function speakBrowser(clean, voiceName = "", onDone, rate = 1.0, onStart = null) {
  const synth = globalThis.speechSynthesis;
  if (!synth) {
    onDone?.();
    return false;
  }
  try {
    synth.cancel();
    const utt = new SpeechSynthesisUtterance(clean);
    utt.rate = rate;
    const started = Date.now();
    utt.onstart = () => onStart?.();
    utt.onend = () => onDone?.(Date.now() - started, rate);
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
 * still waiting and stops the speech now.
 *
 * With `catchUp()` on (Keep up), the voice reads at KEEP_UP_CPS characters a second, the pace the Live view types at. With
 * the smooth reveal on (`smooth()`) each line also has a deadline, the moment the Live view finishes its text, so a voice
 * that falls behind shortens its lines a little to catch up. With the smooth reveal off the text appears at once, so runaway
 * backlogs are trimmed. With `catchUp()` off the voice speaks at 1x. `now` is the clock the Live view's timing is read on.
 *
 * A reply's lines form one run. `onReady` runs once per run, when its first line has started (or has ended or failed
 * without starting), so the Live view can start typing with the voice. `awaitingFirst()` says whether that has not happened yet.
 */
export function createSpeechQueue({
  catchUp = () => false,
  smooth = () => false,
  now = () => Date.now(),
  onReady = () => {},
} = {}) {
  const waiting = [];
  /** When each waiting line's reveal ends, in ms from the run's start (kept in step with waiting). */
  const ends = [];
  /** How long each waiting piece takes to reveal, in step with waiting: a whole line, or one sentence of a neural line. */
  const spanOf = [];
  /** Where the reveal of the run so far ends, in ms from the run's start. */
  let revealFree = 0;
  /** The clock the run's timeline starts from. It is the moment the first line was sent to speech, until the line really starts. */
  let origin = null;
  /** Whether origin is the first line's real start (true), or still the moment it was sent to speech (false). */
  let originFixed = false;
  /** A run is the lines of one reply: from the first line queued until the queue is empty again. */
  let running = false;
  /** The run's first line has not started (or ended) yet, so the Live view holds its typing until it does. */
  let awaiting = false;
  /** This device voice's milliseconds per character at 1x, learned from the lines it has spoken. */
  let msPerChar = DEVICE_MS_PER_CHAR;
  /** Keep up is chosen: each line is read at the keep-up pace. */
  const keepUp = () => catchUp();
  /** The smooth reveal types the text line by line, so a keep-up line also has a deadline: the moment its text is done. */
  const timed = () => keepUp() && smooth();
  /** Milliseconds since the run's first line started. Zero before that. */
  const elapsed = () => (origin === null ? 0 : now() - origin);
  /** Tells the Live view it may start typing. Runs once per run. */
  const markReady = () => {
    if (!awaiting) return;
    awaiting = false;
    onReady();
  };
  let busy = false;
  /** The line after the one being spoken, already asked of the server while that one plays. Null when none is on its way. */
  let ahead = null;

  const dropAhead = () => {
    if (!ahead) return;
    ahead.ctrl.abort();
    ahead = null;
  };

  /**
   * Asks the server for the line at the head of the queue now, so its clip is ready when the line before it ends. Without
   * this each line waited for its own synthesis after the last one finished, about 1.2 s a line, and keep-up fell behind.
   */
  const prefetchHead = () => {
    if (waiting.length === 0) return;
    if (ahead?.line === waiting[0]) return;
    dropAhead();
    const settings = ttsSettings();
    if (isAndroidSpeech() || !neuralReady(settings)) return;
    // Paced speech asks the server for its fastest voice: the clip's own length then sets the exact rate on the element.
    const serverRate = keepUp() ? NEURAL_SERVER_SPEED_MAX : 1.0;
    ahead = prefetchNeural(waiting[0], serverRate, settings);
  };

  /** The clip asked for ahead, when it is for this line and no stop has come since. Any other one is dropped. */
  const takeAhead = (line) => {
    const pre = ahead;
    ahead = null;
    if (pre && pre.line === line && pre.gen === speechGen) return pre;
    pre?.ctrl.abort();
    return null;
  };

  const next = () => {
    if (busy) return;
    if (waiting.length === 0) {
      // The run is over. The next line belongs to another reply, so the Live view waits for its first line again.
      running = false;
      return;
    }
    if (keepUp() && !timed()) {
      // With the smooth reveal off the text appears at once, so a runaway backlog is trimmed.
      const trimmed = trimBacklog(waiting);
      if (trimmed.length !== waiting.length || trimmed.some((line, i) => line !== waiting[i])) {
        waiting.splice(0, waiting.length, ...trimmed);
        // The trimmed lines no longer match their display times, so they have no deadlines to go by.
        ends.length = 0;
        spanOf.length = 0;
      }
    }
    const pacedNow = keepUp();
    const aligned = ends.length === waiting.length;
    // A deadline is the moment the Live view finishes the line. It is measured from the run's start, so the first line has none.
    const deadline = timed() && aligned && origin !== null ? origin + ends[0] : null;
    // Until the run's first line really starts, its clock is the moment that line was sent to speech.
    if (origin === null) origin = now();
    // The span is read before the line leaves the queue, so it stays in step with the line it belongs to.
    const spanAligned = spanOf.length === waiting.length && waiting.length > 0;
    const lineMs = spanAligned ? spanOf[0] : displayMs(waiting[0], KEEP_UP_CPS);
    const line = waiting.shift();
    if (line === undefined) return;
    if (aligned) ends.shift();
    else ends.length = 0;
    if (spanAligned) spanOf.shift();
    else spanOf.length = 0;
    busy = true;
    // The target is read when the line starts, not now: a prefetched clip can start well after the line was taken.
    const pace = pacedNow
      ? { targetMs: () => paceTargetMs({ lineMs, deadline, now: now() }), msPerChar }
      : null;
    const done = (spokenMs, spokenRate) => {
      if (pace) msPerChar = learnMsPerChar(msPerChar, spokenMs, spokenRate, line.length);
      busy = false;
      markReady();
      next();
    };
    // The first line of a run to start is when the Live view starts typing: the run's clock is corrected to that moment.
    const lineStarted = () => {
      if (!originFixed) {
        origin = now();
        originFixed = true;
      }
      markReady();
    };
    const pre = takeAhead(line);
    const started = pre
      ? playPrefetched(pre, 1.0, done, pace, lineStarted)
      : speakText(line, { rate: 1.0, pace, onDone: done, onStart: lineStarted });
    if (!started) {
      busy = false;
      markReady();
      next();
      return;
    }
    prefetchHead();
  };
  return {
    add(text) {
      const clean = cleanForSpeech(text);
      if (!clean) return;
      if (!running) {
        // A new reply: its run starts with this line, and the Live view waits for the line to start.
        running = true;
        awaiting = true;
        origin = null;
        originFixed = false;
        revealFree = 0;
      }
      // Neural keep-up makes one clip per sentence, so the first sentence is heard while the rest is still being made. The
      // device voice makes no clips and speaks the whole line. Either way the pieces' shares add up to the line's display time.
      const pieces = keepUp() && neuralReady(ttsSettings()) ? speechPieces(clean) : [{ text: clean, chars: clean.length }];
      const spans = pieceDisplayMs(pieces, KEEP_UP_CPS);
      pieces.forEach((piece, i) => {
        waiting.push(piece.text);
        spanOf.push(spans[i]);
        // The Live view reveals lines one after another, so each piece is revealed once the pieces before it are done.
        revealFree = Math.max(revealFree, elapsed()) + spans[i];
        ends.push(revealFree);
      });
      // A line that has to wait is asked for now, so it does not wait for its synthesis as well.
      if (busy) prefetchHead();
      next();
    },
    /** Whether the run's first line has yet to start, so the Live view should hold its typing. */
    awaitingFirst() {
      return awaiting;
    },
    clear() {
      waiting.length = 0;
      ends.length = 0;
      spanOf.length = 0;
      revealFree = 0;
      origin = null;
      originFixed = false;
      running = false;
      dropAhead();
      busy = false;
      stopSpeaking();
      markReady();
    },
  };
}

export function stopSpeaking() {
  speechGen += 1;
  nativeBusy = false;
  nativeStopSpeaking();
  try {
    activeFetch?.abort();
    activePrefetch?.abort();
  } catch {
    /* ignore */
  }
  activeFetch = null;
  activePrefetch = null;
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
 * Calls onTranscript(text, isFinal), onState(listening), onLevel({rms,peak,level,clipping}) and onError(message).
 */
export function toggleBotMic({ onTranscript, onState, onError, onLevel } = {}) {
  if (desktopDictationAvailable()) return toggleDesktopMic({ onTranscript, onState, onError, onLevel });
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
    onLevel: (reading) => onLevel?.(reading),
    onFinal: (text) => {
      const last = (text || heard).trim();
      if (last) onTranscript?.(last, true);
    },
    onError: (msg) => onError?.(msg),
  }).finally(() => onState?.(false));
  return true;
}

/** The desktop app's dictation: streams live partials when warm STT is up, and feeds the shared VU clipping meter. */
function toggleDesktopMic({ onTranscript, onState, onError, onLevel }) {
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
  startDesktopDictation({
    deviceId: savedMic()?.id || null,
    onLevel: (reading) => onLevel?.(reading),
    onPartial: (text) => {
      if (text?.trim()) onTranscript?.(text.trim(), false);
    },
  }).catch((err) => {
    onState?.(false);
    onError?.(String(err?.message || err));
  });
  return true;
}
