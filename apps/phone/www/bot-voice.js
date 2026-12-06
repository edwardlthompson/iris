/**
 * Voice conversation engine for Iris Bots:
 * - Speech-to-text microphone input (Web Speech API)
 * - Text-to-speech read-aloud (native speechSynthesis, strips markdown for natural speech)
 */

let activeRec = null;

export function hasSpeechInput() {
  return Boolean(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);
}

export function hasSpeechOutput() {
  return Boolean(globalThis.speechSynthesis);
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

/** Speak text aloud: prefers an optional local neural TTS endpoint (Kokoro/Piper), else OS speechSynthesis. */
export function speakText(text) {
  const clean = cleanForSpeech(text);
  if (!clean) return false;
  stopSpeaking();
  const localUrl = (() => {
    try {
      return globalThis.localStorage?.getItem("iris.localTtsUrl") || "";
    } catch {
      return "";
    }
  })();
  if (localUrl && typeof fetch === "function" && typeof Audio === "function") {
    void fetch(localUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: clean, voice: "af_heart", response_format: "mp3" }),
    })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error("tts"))))
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        activeAudio = new Audio(url);
        activeAudio.onended = () => URL.revokeObjectURL(url);
        return activeAudio.play();
      })
      .catch(() => speakBrowser(clean));
    return true;
  }
  return speakBrowser(clean);
}

function speakBrowser(clean) {
  const synth = globalThis.speechSynthesis;
  if (!synth) return false;
  try {
    synth.cancel();
    const utt = new SpeechSynthesisUtterance(clean);
    utt.rate = 1.04;
    const voices = synth.getVoices?.() || [];
    const pref =
      voices.find((v) => /natural|neural|aria|jenny|google us english/i.test(v.name) && /^en/i.test(v.lang)) ||
      voices.find((v) => /^en-US/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang));
    if (pref) utt.voice = pref;
    synth.speak(utt);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking() {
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

/** Toggle microphone dictation. Calls onTranscript(text, isFinal) and onState(listening). */
export function toggleBotMic({ onTranscript, onState, onError } = {}) {
  if (activeRec) {
    try {
      activeRec.stop();
    } catch {
      /* ignore */
    }
    activeRec = null;
    onState?.(false);
    return false;
  }
  const Rec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Rec) {
    onError?.("Voice input is not supported in this browser.");
    return false;
  }
  stopSpeaking();
  const rec = new Rec();
  rec.lang = "en-US";
  rec.interimResults = true;
  rec.continuous = false;
  let finalText = "";
  rec.onstart = () => onState?.(true);
  rec.onresult = (ev) => {
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
      const chunk = ev.results[i][0]?.transcript || "";
      if (ev.results[i].isFinal) finalText += chunk;
      else interim += chunk;
    }
    onTranscript?.((finalText + interim).trim(), false);
  };
  rec.onerror = (ev) => {
    activeRec = null;
    onState?.(false);
    if (ev.error && ev.error !== "no-speech") onError?.(`Mic error: ${ev.error}`);
  };
  rec.onend = () => {
    activeRec = null;
    onState?.(false);
    if (finalText.trim()) onTranscript?.(finalText.trim(), true);
  };
  activeRec = rec;
  try {
    rec.start();
    return true;
  } catch (err) {
    activeRec = null;
    onState?.(false);
    onError?.(err instanceof Error ? err.message : "Could not start mic");
    return false;
  }
}
