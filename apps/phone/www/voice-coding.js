/** Continuous hands-free voice coding loop with barge-in and spoken safety commands (A-075). */

export function parseVoiceSafetyCommand(transcript) {
  const t = String(transcript || "").trim().toLowerCase();
  if (/^(allow|approve|confirm|yes)\b/.test(t)) return "allow";
  if (/^(deny|reject|cancel|no)\b/.test(t)) return "deny";
  if (/^(stop|halt|abort)\b/.test(t)) return "stop";
  return null;
}

export function createVoiceCodingLoop({ onPrompt, onSafetyCommand, onStatus } = {}) {
  const Rec =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;
  let rec = null;
  let active = false;

  const stopSpeaking = () => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* optional */
    }
  };

  return {
    supported: Boolean(Rec),
    isActive: () => active,
    speak(text) {
      if (typeof window === "undefined" || !window.speechSynthesis) return;
      stopSpeaking();
      const u = new SpeechSynthesisUtterance(String(text || "").slice(0, 600));
      window.speechSynthesis.speak(u);
    },
    start() {
      if (!Rec) {
        onStatus?.("SpeechRecognition unavailable in this browser.");
        return false;
      }
      if (active) return true;
      rec = new Rec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      rec.onstart = () => {
        active = true;
        onStatus?.("Voice coding active — speak a prompt, or say allow / deny / stop.");
      };
      rec.onspeechstart = () => {
        // Real barge-in: immediately interrupt TTS when the owner starts speaking.
        stopSpeaking();
      };
      rec.onresult = (ev) => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const item = ev.results[i];
          const text = String(item[0]?.transcript || "").trim();
          if (!item.isFinal || !text) continue;
          const safety = parseVoiceSafetyCommand(text);
          if (safety) onSafetyCommand?.(safety, text);
          else onPrompt?.(text);
        }
      };
      rec.onend = () => {
        if (active) {
          try {
            rec.start();
          } catch {
            active = false;
          }
        }
      };
      rec.onerror = (e) => onStatus?.(`Voice error: ${e?.error || "unknown"}`);
      rec.start();
      return true;
    },
    stop() {
      active = false;
      stopSpeaking();
      try {
        rec?.stop();
      } catch {
        /* ignore */
      }
      onStatus?.("Voice coding stopped.");
    },
  };
}
