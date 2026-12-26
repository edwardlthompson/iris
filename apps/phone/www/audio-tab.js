/**
 * Generative Audio tab: Generative Speech (TTS & Voice Clone), Generative Music, and Sound Effects (SFX).
 */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function bindAudioTab({ root, send }) {
  let mode = "speech"; // "speech" | "voice_clone" | "music" | "sfx"
  let voiceEngines = [];
  let clips = [];
  let busy = false;
  let statusText = "";

  function paint() {
    if (!root) return;
    const promptPlaceholder =
      mode === "speech"
        ? "Enter the text to speak aloud…"
        : mode === "voice_clone"
          ? "Enter text to speak in the cloned voice…"
          : mode === "music"
            ? "Describe the music (e.g. 'upbeat lo-fi synthwave beat, 110 BPM, warm analog bass')…"
            : "Describe the sound effect (e.g. 'cinematic sci-fi door whoosh with metallic latch')…";

    const engineChips = voiceEngines.length
      ? voiceEngines
          .map(
            (e) =>
              `<span class="uxPill">${e.running ? "🟢" : e.installed ? "🟡" : "⚪"} ${esc(e.label || e.id)}${
                !e.installed
                  ? ` <button type="button" class="opt" data-voice-install="${esc(e.id)}" style="margin-left:4px;padding:1px 6px;font-size:11px">Install</button>`
                  : !e.running
                    ? ` <button type="button" class="opt" data-voice-start="${esc(e.id)}" style="margin-left:4px;padding:1px 6px;font-size:11px">Start</button>`
                    : ""
              }</span>`,
          )
          .join(" ")
      : `<span class="hint">Checking local voice engines…</span>`;

    const clipRows = clips.length
      ? clips
          .map(
            (c, i) =>
              `<div style="border:1px solid var(--line,#3c3c3c);border-radius:10px;padding:10px;margin:8px 0;background:rgba(255,255,255,.03)">` +
              `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">` +
              `<strong>${esc(c.mode.toUpperCase())} · ${esc(c.engine || "Iris Audio")}</strong>` +
              `<span class="hint">${esc(c.createdAt)}</span>` +
              `</div>` +
              `<div class="hint" style="margin-bottom:6px">${esc(c.prompt)}</div>` +
              (c.src
                ? `<audio controls src="${esc(c.src)}" style="width:100%;height:36px"></audio>` +
                  `<div style="margin-top:6px"><a class="opt" href="${esc(c.src)}" data-export-name="iris-audio-${i + 1}.wav" style="display:inline-block;text-decoration:none">⬇ Download WAV</a></div>`
                : `<div class="hint">${esc(c.note || "Spec queued.")}</div>`) +
              `</div>`,
          )
          .join("")
      : `<div class="hint" style="padding:12px 0">No audio generated yet. Pick Speech, Voice Clone, Music, or SFX above and tap Generate.</div>`;

    root.innerHTML =
      `<div style="max-width:860px;margin:0 auto;padding:12px;display:grid;gap:12px">` +
      `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">` +
      `<h2 style="margin:0;font-size:18px">🎵 Generative Audio</h2>` +
      `<div class="uxPillWrap">${engineChips}</div>` +
      `</div>` +
      `<div style="display:flex;gap:6px;flex-wrap:wrap">` +
      `<button type="button" class="opt ${mode === "speech" ? "on" : ""}" data-audio-mode="speech">🗣 Speech (TTS)</button>` +
      `<button type="button" class="opt ${mode === "voice_clone" ? "on" : ""}" data-audio-mode="voice_clone">🎙 Voice Clone</button>` +
      `<button type="button" class="opt ${mode === "music" ? "on" : ""}" data-audio-mode="music">🎼 Music</button>` +
      `<button type="button" class="opt ${mode === "sfx" ? "on" : ""}" data-audio-mode="sfx">🔊 Sound FX</button>` +
      `</div>` +
      `<textarea id="audioPrompt" rows="3" placeholder="${esc(promptPlaceholder)}" style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid var(--line,#3c3c3c);background:var(--ctl,#1e1e1e);color:inherit"></textarea>` +
      `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">` +
      (mode === "speech" || mode === "voice_clone"
        ? `<label style="display:flex;align-items:center;gap:6px">Voice <select id="audioVoice"><option value="af_heart">Heart (Warm Female)</option><option value="am_adam">Adam (Deep Male)</option><option value="af_bella">Bella (Clear)</option><option value="bf_emma">Emma (British)</option><option value="sapi">System Voice (SAPI)</option></select></label>`
        : `<label style="display:flex;align-items:center;gap:6px">Duration <input id="audioDuration" type="number" min="2" max="30" value="6" style="width:64px" />s</label>`) +
      (mode === "voice_clone"
        ? `<input id="audioRefVoice" placeholder="Reference voice WAV/MP3 path or URL" style="flex:1;min-width:180px" />`
        : "") +
      `<button type="button" id="audioGenBtn" class="opt" style="margin-left:auto;background:var(--accent,#0e639c);color:#fff" ${busy ? "disabled" : ""}>${busy ? "Generating…" : "✨ Generate Audio"}</button>` +
      `</div>` +
      (statusText ? `<div class="uxNotice" role="status">${esc(statusText)}</div>` : "") +
      `<div>${clipRows}</div>` +
      `</div>`;

    root.querySelectorAll("[data-audio-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        mode = b.getAttribute("data-audio-mode") || "speech";
        paint();
      }),
    );
    root.querySelectorAll("[data-voice-install]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-voice-install");
        if (id) send({ type: "voice_install", engineId: id });
        statusText = `Installing ${id}…`;
        paint();
      }),
    );
    root.querySelectorAll("[data-voice-start]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-voice-start");
        if (id) send({ type: "voice_start", engineId: id });
        statusText = `Starting ${id}…`;
        paint();
      }),
    );
    root.querySelector("#audioGenBtn")?.addEventListener("click", () => {
      const prompt = root.querySelector("#audioPrompt")?.value?.trim() || "";
      if (!prompt) {
        statusText = "Enter a prompt or script first.";
        paint();
        return;
      }
      const voice = root.querySelector("#audioVoice")?.value || "af_heart";
      const durationSec = Number(root.querySelector("#audioDuration")?.value || 6);
      const refPath = root.querySelector("#audioRefVoice")?.value?.trim() || "";
      busy = true;
      statusText = `Generating ${mode}…`;
      paint();
      send({ type: "audio_generate", mode, prompt, voice, durationSec, refPath });
    });
  }

  return {
    open() {
      paint();
      send({ type: "voice_engines_list" });
    },
    onMessage(msg) {
      if (
        (msg.type === "voice_list_result" || msg.type === "voice_engines_result") &&
        Array.isArray(msg.engines)
      ) {
        voiceEngines = msg.engines;
        paint();
      } else if (msg.type === "audio_generated") {
        busy = false;
        statusText = msg.ok ? `Generated ${msg.mode} via ${msg.engine || "Iris Audio"} ✓` : msg.error || "Audio generation failed";
        if (msg.ok) {
          const src = msg.base64 ? `data:${msg.mimeType || "audio/wav"};base64,${msg.base64}` : "";
          clips.unshift({
            mode: msg.mode || mode,
            prompt: msg.prompt || "",
            engine: msg.engine || "Iris Audio",
            src,
            note: msg.note || "",
            createdAt: new Date().toLocaleTimeString(),
          });
          clips = clips.slice(0, 12);
        }
        paint();
      }
    },
  };
}
