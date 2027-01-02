/**
 * Speech to text for the composer. Android uses the phone's speech recognizer through IrisLink
 * (no account needed). Other browsers use the Web Speech API when they have it.
 */
import { nativePlugin } from "./native-link.js";
import { desktopDictationAvailable } from "./voice-desktop.js";

let session = null;
// True while the native permission prompt is open, before the session exists.
let starting = false;

function webRecognizer() {
  return globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;
}

/**
 * Dictation can be offered here: the Android app, the desktop app (its own recognizer, with a
 * microphone picker), or a browser with the Web Speech API.
 */
export function voiceSupported() {
  return Boolean(nativePlugin() || desktopDictationAvailable() || webRecognizer());
}

export function dictationActive() {
  return session !== null;
}

/** The text already in the box, then the spoken words, with a space between when needed. */
export function joinDictation(base, spoken) {
  if (!spoken) return base;
  if (!base || /\s$/.test(base)) return base + spoken;
  return `${base} ${spoken}`;
}

function endSession() {
  session?.handle?.remove?.();
  session = null;
}

/**
 * Starts listening. onPartial gets the words so far, onFinal the last words when the user stops,
 * onError a short message when dictation cannot run.
 */
export async function startDictation({ onPartial, onFinal, onError, onLevel = null }) {
  if (session || starting) return;
  const plugin = nativePlugin();
  if (plugin) {
    // Set before the first await, so a second tap during the permission prompt starts no second listen.
    starting = true;
    try {
      const mic = await plugin.requestMic().catch((e) => ({ microphone: false, error: String(e?.message || e) }));
      if (!mic?.microphone) {
        onError(mic?.error ? `Mic request failed (${mic.error}).` : "Allow the microphone for Iris to dictate.");
        return;
      }
      // Capacitor's Android bridge may return a plain { remove } handle rather than a Promise.
      const handle = await Promise.resolve(
        plugin.addListener("speechPartial", (d) => onPartial(String(d?.text || ""))),
      ).catch(() => null);
      const lvlHandle = onLevel
        ? await Promise.resolve(plugin.addListener("speechLevel", (d) => onLevel(d))).catch(() => null)
        : null;
      session = {
        handle: {
          remove: () => {
            handle?.remove?.();
            lvlHandle?.remove?.();
          },
        },
        stop: () => plugin.stopListening().catch(() => {}),
      };
    } catch (e) {
      onError(`Dictation setup failed (${String(e?.message || e)}).`);
      return;
    } finally {
      starting = false;
    }
    try {
      const res = await plugin.listen();
      endSession();
      const text = String(res?.text || "");
      const err = String(res?.error || "");
      if (!text && err) onError(`Dictation failed (${err}).`);
      else onFinal(text);
    } catch (e) {
      endSession();
      onError(String(e?.message || "Dictation stopped."));
    }
    return;
  }
  const Rec = webRecognizer();
  if (!Rec) {
    onError("Voice input is not available in this browser.");
    return;
  }
  const rec = new Rec();
  rec.lang = globalThis.navigator?.language || "en-US";
  rec.continuous = true;
  rec.interimResults = true;
  let finalText = "";
  rec.onresult = (ev) => {
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
      const text = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) finalText += text;
      else interim += text;
    }
    onPartial(finalText + interim);
  };
  // Resolves when the recognizer ends, so the caller keeps the listening state until then.
  await new Promise((resolve) => {
    rec.onerror = (ev) => {
      endSession();
      if (ev.error !== "no-speech" && ev.error !== "aborted") onError(`Voice input stopped (${ev.error}).`);
      resolve();
    };
    rec.onend = () => {
      endSession();
      onFinal(finalText);
      resolve();
    };
    session = { stop: () => rec.stop() };
    rec.start();
  });
}

export function stopDictation() {
  session?.stop?.();
}
