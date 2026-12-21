/**
 * Opt-in "Hey Iris" wake-word detector via continuous Web Speech API (B-025).
 */
export function matchesWakePhrase(transcript, phrase = "hey iris") {
  const norm = String(transcript || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const target = String(phrase || "hey iris").toLowerCase().trim();
  return norm.includes(target);
}

export function createWakeWordListener({ phrase = "hey iris", onWake } = {}) {
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  let rec = null;
  let enabled = false;

  function start() {
    if (!SR || enabled) return Boolean(SR);
    enabled = true;
    rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const text = ev.results[i]?.[0]?.transcript || "";
        if (matchesWakePhrase(text, phrase)) {
          onWake?.(text);
          break;
        }
      }
    };
    rec.onend = () => {
      if (enabled) {
        try {
          rec.start();
        } catch {
          /* ignore rapid restart race */
        }
      }
    };
    try {
      rec.start();
      return true;
    } catch {
      enabled = false;
      return false;
    }
  }

  function stop() {
    enabled = false;
    try {
      rec?.stop();
    } catch {
      /* ignore */
    }
    rec = null;
  }

  return { start, stop, isSupported: () => Boolean(SR), isRunning: () => enabled };
}
