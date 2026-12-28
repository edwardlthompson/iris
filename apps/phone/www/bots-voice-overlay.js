/**
 * Full-screen hands-free Voice Call overlay for mobile & desktop bot conversations.
 */
import { isSpeaking, speakText, stopSpeaking, toggleBotMic } from "./bot-voice.js";
import { escHtml } from "./bots-tab-form.js";

export function createVoiceOverlay(rootEl, { onSend, onEngineChange, onEngineLoad }) {
  let active = false;
  let botName = "";
  let state = "idle"; // idle | listening | thinking | speaking
  let lastUser = "";
  let lastBot = "";
  let interim = "";
  let camStream = null;
  let camOn = false;
  let screenStream = null;
  let screenOn = false;
  let voiceMode = "auto";
  let voiceResolved = "chained";
  let voiceEngines = [];

  async function toggleScreenShare() {
    if (screenOn) {
      screenStream?.getTracks().forEach((t) => t.stop());
      screenStream = null;
      screenOn = false;
      paint();
      return;
    }
    try {
      screenStream = await navigator.mediaDevices?.getDisplayMedia?.({ video: true, audio: false });
      screenOn = Boolean(screenStream);
      screenStream?.getVideoTracks?.()?.[0]?.addEventListener?.("ended", () => {
        screenStream = null;
        screenOn = false;
        paint();
      });
    } catch {
      screenOn = false;
    }
    paint();
    const vid = rootEl.querySelector(".bvCam");
    if (vid && screenStream) vid.srcObject = screenStream;
  }

  async function toggleCamera() {
    if (camOn) {
      camStream?.getTracks().forEach((t) => t.stop());
      camStream = null;
      camOn = false;
      paint();
      return;
    }
    try {
      camStream = await navigator.mediaDevices?.getUserMedia?.({ video: { facingMode: "user" }, audio: false });
      camOn = Boolean(camStream);
    } catch {
      camOn = false;
    }
    paint();
    const vid = rootEl.querySelector(".bvCam");
    if (vid && camStream) vid.srcObject = camStream;
  }

  function captureCamFrame() {
    const vid = rootEl.querySelector(".bvCam");
    if (!vid || (!camOn && !screenOn) || !vid.videoWidth) return null;
    const c = document.createElement("canvas");
    c.width = Math.min(640, vid.videoWidth);
    c.height = Math.round((c.width / vid.videoWidth) * vid.videoHeight);
    c.getContext("2d")?.drawImage(vid, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  }

  function el() {
    let node = rootEl.querySelector(".botsVoiceOverlay");
    if (!node) {
      node = document.createElement("div");
      node.className = "botsVoiceOverlay";
      node.hidden = true;
      rootEl.appendChild(node);
    }
    return node;
  }

  function paint() {
    const node = el();
    node.hidden = !active;
    if (!active) return;
    const label =
      state === "listening"
        ? "Listening… tap orb to stop"
        : state === "thinking"
          ? `${botName} is thinking…`
          : state === "speaking"
            ? "Speaking… tap orb to interrupt"
            : "Tap orb to speak";
    const engineOpts = [
      ["auto", "Auto"],
      ["chained", "Iris Default"],
      ...(voiceEngines.length
        ? voiceEngines.map((e) => [e.id, `${e.label}${e.ready ? "" : " (no key)"}`])
        : [
            ["grok-live", "Grok Voice (xAI)"],
            ["gemini-live", "Gemini Live"],
            ["gpt-live", "GPT-Live (OpenAI)"],
            ["elevenlabs-live", "ElevenLabs Live"],
          ]),
    ]
      .map(([id, lbl]) => `<option value="${escHtml(id)}"${voiceMode === id ? " selected" : ""}>${escHtml(lbl)}</option>`)
      .join("");
    node.innerHTML =
      `<div class="bvTop"><span class="bvName">${escHtml(botName || "Bot")}</span>` +
      `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">` +
      `<select class="botsBtn" data-bv-engine aria-label="Voice chat model" style="max-width:165px">${engineOpts}</select>` +
      `<button type="button" class="botsBtn" data-bv="cam">${camOn ? "📷 Cam On" : "📷 Cam"}</button>` +
      `<button type="button" class="botsBtn" data-bv="screen">${screenOn ? "📺 Sharing" : "📺 Share"}</button>` +
      `<button type="button" class="botsBtn" data-bv="close">✕ End</button></div></div>` +
      `<div class="hint" style="text-align:center;font-size:11px;margin-top:4px;opacity:.8">Engine: ${escHtml(voiceResolved === "chained" ? "Iris Default (STT → Bot → TTS)" : voiceResolved)}</div>` +
      (camOn || screenOn ? `<video class="bvCam" autoplay muted playsinline style="width:140px;height:105px;object-fit:cover;border-radius:10px;margin:8px auto 0;border:1px solid rgba(255,255,255,.2)"></video>` : "") +
      `<div class="bvCenter">` +
      `<button type="button" class="bvOrb ${state}" data-bv="orb" aria-label="${escHtml(label)}">` +
      `<span class="bvOrbCore">${state === "listening" ? "🎙" : state === "thinking" ? "⋯" : state === "speaking" ? "🔊" : "🎤"}</span>` +
      `</button>` +
      `<div class="bvState">${escHtml(label)}</div>` +
      `</div>` +
      `<div class="bvTranscript">` +
      (interim ? `<div class="bvLine bvInterim">“${escHtml(interim)}”</div>` : "") +
      (lastUser ? `<div class="bvLine bvUser"><b>You:</b> ${escHtml(lastUser)}</div>` : "") +
      (lastBot ? `<div class="bvLine bvBot"><b>${escHtml(botName)}:</b> ${escHtml(lastBot.slice(0, 320))}</div>` : "") +
      `</div>`;
  }

  function startListening() {
    stopSpeaking();
    interim = "";
    const ok = toggleBotMic({
      onState: (on) => {
        if (!active) return;
        if (on) state = "listening";
        else if (state === "listening") state = "idle";
        paint();
      },
      onTranscript: (text, isFinal) => {
        if (!active) return;
        interim = text;
        paint();
        if (isFinal && text.trim()) {
          lastUser = text.trim();
          interim = "";
          state = "thinking";
          paint();
          const frame = captureCamFrame();
          onSend(lastUser, frame ? { imageDataUrl: frame } : undefined);
        }
      },
      onError: () => {
        if (!active) return;
        state = "idle";
        paint();
      },
    });
    if (!ok) {
      state = "idle";
      paint();
    }
  }

  rootEl.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-bv]");
    if (!btn) return;
    if (btn.dataset.bv === "cam") {
      void toggleCamera();
      return;
    }
    if (btn.dataset.bv === "screen") {
      void toggleScreenShare();
      return;
    }
    if (btn.dataset.bv === "close") {
      close();
    } else if (btn.dataset.bv === "orb") {
      if (state === "speaking") {
        stopSpeaking();
        startListening();
      } else if (state === "listening") {
        toggleBotMic({});
        state = "idle";
        paint();
      } else if (state === "idle") {
        startListening();
      }
    }
  });

  rootEl.addEventListener("change", (ev) => {
    const sel = ev.target?.closest?.("[data-bv-engine]");
    if (!sel) return;
    voiceMode = sel.value || "auto";
    onEngineChange?.(voiceMode);
    paint();
  });

  function open(name) {
    botName = name || "Bot";
    active = true;
    state = "idle";
    interim = "";
    onEngineLoad?.();
    paint();
    startListening();
  }

  function close() {
    active = false;
    state = "idle";
    camStream?.getTracks().forEach((t) => t.stop());
    camStream = null;
    camOn = false;
    screenStream?.getTracks().forEach((t) => t.stop());
    screenStream = null;
    screenOn = false;
    stopSpeaking();
    paint();
  }

  function onReply(text) {
    if (!active) return;
    lastBot = String(text || "");
    state = "speaking";
    paint();
    speakText(lastBot);
    setTimeout(() => {
      if (active && state === "speaking" && !isSpeaking()) {
        state = "idle";
        paint();
      }
    }, 1200);
  }

  function setBusy(busy) {
    if (!active) return;
    if (busy) {
      state = "thinking";
      paint();
    }
  }

  function setVoiceStatus(snap) {
    if (!snap) return;
    if (typeof snap.mode === "string") voiceMode = snap.mode;
    if (typeof snap.resolved === "string") voiceResolved = snap.resolved;
    if (Array.isArray(snap.engines)) voiceEngines = snap.engines;
    if (active) paint();
  }

  return { open, close, isOpen: () => active, onReply, setBusy, setVoiceStatus };
}
