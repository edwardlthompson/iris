/**
 * Connects the Voices sheet to the host: asks for the engines, sends install / start / stop, keeps the progress of
 * each install, and when an engine is ready makes it the read-aloud voice. boot.js hands it the host's messages.
 */
import { saveTtsSettings, ttsSettings } from "./bot-voice.js";
import { isAndroidSpeech } from "./native-link.js";
import { engineCards, settingsForEngine } from "./voice-engines-model.js";
import { repaintVoiceEnginesSheet, showVoiceEnginesSheet } from "./voice-engines-ui.js";

const VOICE_TYPES = new Set([
  "voice_engines_result",
  "voice_progress",
  "voice_install_done",
  "voice_action_done",
]);

/**
 * @param {{ send: (msg: object) => void, setStatus: (text: string, isError?: boolean) => void }} deps
 */
export function createVoiceEngines({ send, setStatus }) {
  let engines = [];
  const progress = {};
  let busyEngine = null;

  const cards = () => {
    const s = ttsSettings();
    return engineCards(engines, {
      chosenUrl: s.quality === "neural" ? s.url : "",
      progress,
      busy: busyEngine,
    });
  };

  const repaint = () => {
    repaintVoiceEnginesSheet(cards());
  };

  function onAction(action, engineId) {
    const engine = engines.find((e) => e.id === engineId);
    if (action === "install") {
      if (busyEngine) return;
      busyEngine = engineId;
      progress[engineId] = { engineId, stage: "python", pct: 1, phase: "working", detail: "Starting the install…" };
      send({ type: "voice_install", engineId });
    } else if (action === "start") {
      progress[engineId] = { engineId, stage: "server", pct: 5, phase: "working", detail: "Starting the voice…" };
      send({ type: "voice_start", engineId });
    } else if (action === "stop") {
      send({ type: "voice_stop", engineId });
    } else if (action === "use" && engine && isAndroidSpeech()) {
      setStatus("Android reads aloud with its own voices. Neural voices are for the desktop.");
    } else if (action === "use" && engine) {
      saveTtsSettings({ ...ttsSettings(), ...settingsForEngine(engine) });
      setStatus(`${engine.label} is now the read-aloud voice.`);
    }
    repaint();
  }

  return {
    /** Opens the Voices sheet and asks the host for the current engines. */
    open() {
      showVoiceEnginesSheet(cards(), { onAction });
      send({ type: "voice_engines_list" });
    },
    /** Takes a host message if it is a voice one. Returns true when it was handled. */
    handle(msg) {
      if (!msg || !VOICE_TYPES.has(msg.type)) return false;
      if (msg.type === "voice_engines_result") {
        engines = Array.isArray(msg.engines) ? msg.engines : [];
        repaint();
      } else if (msg.type === "voice_progress") {
        progress[msg.engineId] = msg;
        repaint();
      } else if (msg.type === "voice_install_done") {
        busyEngine = null;
        const engineId = String(msg.engineId || "");
        if (msg.ok) {
          progress[engineId] = { engineId, pct: 100, phase: "ready", detail: msg.message || "Ready." };
          // The first ready voice becomes the read-aloud voice, so the Live view speaks with it at once.
          if (msg.url) saveTtsSettings({ ...ttsSettings(), quality: "neural", url: msg.url });
        } else {
          const last = progress[engineId]?.pct ?? 0;
          progress[engineId] = { engineId, pct: last, phase: "error", detail: msg.message || "The install failed." };
        }
        setStatus(msg.message || (msg.ok ? "Voice ready." : "The voice install failed."), !msg.ok);
        send({ type: "voice_engines_list" });
        repaint();
      } else if (msg.type === "voice_action_done") {
        const engineId = String(msg.engineId || "");
        delete progress[engineId];
        send({ type: "voice_engines_list" });
        if (!msg.ok && msg.action === "voice_start") setStatus("The voice did not start. See ~/.iris/voice/server.log.", true);
        repaint();
      }
      return true;
    },
  };
}
