/**
 * Desktop dictation. The microphone chosen in the picker is recorded here, the audio goes to the
 * Windows speech recognizer through the Iris desktop app (packaging/windows/dictate.ps1), and the
 * words come back when dictation stops. No account and no network speech service.
 */

import { computeMicLevels } from "./mic-meter.js";

const KEY = "iris.micDevice";
const RATE = 16000;
const STT_WS_KEY = "iris.sttWsUrl";
const DEFAULT_STT_WS = "ws://127.0.0.1:8082";

let session = null;

function tauri() {
  return globalThis.__TAURI_INTERNALS__ ?? null;
}

/** True inside the Iris desktop app, which has the recognizer behind it. */
export function desktopDictationAvailable() {
  return typeof tauri()?.invoke === "function";
}

export function recordingNow() {
  return session !== null;
}

/** The microphone the user picked: { id, label }, or null for the system default. */
export function savedMic() {
  try {
    const mic = JSON.parse(localStorage.getItem(KEY) || "null");
    return mic && typeof mic.id === "string" ? mic : null;
  } catch {
    return null;
  }
}

export function saveMic(mic) {
  try {
    if (mic) localStorage.setItem(KEY, JSON.stringify(mic));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the choice lasts for this session only */
  }
}

/** The microphones on this PC. Their names appear after one permission grant, so ask once if needed. */
export async function listMics() {
  const media = globalThis.navigator?.mediaDevices;
  if (!media?.enumerateDevices) return [];
  let devices = await media.enumerateDevices();
  if (devices.some((d) => d.kind === "audioinput" && !d.label) && media.getUserMedia) {
    try {
      const probe = await media.getUserMedia({ audio: true });
      probe.getTracks().forEach((t) => t.stop());
      devices = await media.enumerateDevices();
    } catch {
      /* no permission yet: the microphones are listed without names */
    }
  }
  return devices
    .filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications")
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}

/**
 * Mono float samples (from the microphone, at `inRate`) to 16-bit little-endian PCM at 16 kHz.
 * Each output sample averages the input samples it covers.
 */
export function toPcm16(samples, inRate, outRate = RATE) {
  const ratio = inRate / outRate;
  const outLen = Math.floor(samples.length / ratio);
  const out = new Uint8Array(outLen * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < outLen; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.max(start + 1, Math.min(samples.length, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += samples[j];
    const v = Math.max(-1, Math.min(1, sum / (end - start)));
    view.setInt16(i * 2, Math.round(v < 0 ? v * 0x8000 : v * 0x7fff), true);
  }
  return out;
}

/**
 * A low-pass filter (a second-order RBJ biquad) for audio that is about to be downsampled. It keeps
 * high frequencies from folding back into the speech band, which is what made words garble. The
 * filter state carries across calls, so it runs continuously over the recording.
 */
export function makeLowPass(fs, cutoff = 7200) {
  const w0 = (2 * Math.PI * cutoff) / fs;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 - cos) / 2 / a0;
  const b1 = (1 - cos) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (input) => {
    const out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const x = input[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      out[i] = y;
    }
    return out;
  };
}

/** Peak + RMS measurement for the green -> yellow -> red VU clipping meter (STT-08). */
export function measureMic(samples) {
  return computeMicLevels(samples);
}

/** How loud a block of samples is: 0 for silence, 1 for loud speech or more. */
export function levelOf(samples) {
  return computeMicLevels(samples).level;
}

/**
 * Multi-segment assembler for streaming STT servers (`sherpa-onnx` online WS resets `text` per
 * `segment` index after endpoint pauses and marks completed utterances with `is_final: true`).
 * Keeps every finalized segment instead of overwriting with only the last segment.
 */
export function createSegmentAssembler() {
  const completed = [];
  let activeSegId = null;
  let activeText = "";
  let lastFinalSegId = null;

  const full = () => {
    const parts = activeText ? [...completed, activeText] : completed;
    return parts.filter(Boolean).join(" ").replace(/\s{2,}/g, " ").trim();
  };

  return {
    push(frame) {
      const seg = typeof frame?.segment === "number" ? frame.segment : null;
      const text = String(frame?.text || "").trim();
      const isFinal = Boolean(frame?.is_final);
      if (seg !== null && activeSegId !== null && seg !== activeSegId) {
        if (activeText && lastFinalSegId !== activeSegId) {
          completed.push(activeText);
          lastFinalSegId = activeSegId;
        }
        activeText = "";
      }
      if (seg !== null) activeSegId = seg;
      if (!text) return full();
      if (isFinal) {
        if (seg === null || lastFinalSegId !== seg) {
          completed.push(text);
          if (seg !== null) lastFinalSegId = seg;
        }
        activeText = "";
      } else {
        activeText = text;
      }
      return full();
    },
    finalize() {
      if (activeText && (activeSegId === null || lastFinalSegId !== activeSegId)) {
        completed.push(activeText);
        if (activeSegId !== null) lastFinalSegId = activeSegId;
      }
      activeText = "";
      return full();
    },
  };
}

/**
 * Starts recording from `deviceId` (or the system default). `onLevel` gets `{ rms, peak, level, clipping }`
 * while recording. If the warm local streaming STT daemon (`ws://127.0.0.1:8082`) answers, streams raw
 * Float32 PCM binary frames via AudioWorkletNode and delivers live `onPartial` / `onFinal` text across
 * every utterance segment until Stop.
 */
export async function startDesktopDictation({
  deviceId = null,
  onLevel = () => {},
  onPartial = null,
  onFinal = null,
} = {}) {
  if (session) return session.label;
  const media = globalThis.navigator?.mediaDevices;
  if (!media?.getUserMedia) throw new Error("This PC does not give Iris access to a microphone.");
  const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  let stream = null;
  try {
    stream = await media.getUserMedia({ audio: deviceId ? { ...audio, deviceId: { exact: deviceId } } : audio });
  } catch (e) {
    if (e?.name === "NotAllowedError" || e?.name === "SecurityError") {
      throw new Error(
        "Iris is not allowed to use the microphone. In Windows, allow desktop apps to use the microphone (Settings > Privacy & security > Microphone).",
      );
    }
    if (!deviceId) throw new Error("Could not open the microphone.");
    // The chosen microphone is not connected any more: use the system default instead.
    try {
      stream = await media.getUserMedia({ audio });
    } catch {
      throw new Error("Could not open the microphone.");
    }
  }

  // Try the warm loopback streaming STT WebSocket first (~150 ms partials, 0 GB VRAM CPU default).
  let sttWs = null;
  const assembler = createSegmentAssembler();
  let lastStreamText = "";
  let doneResolve = null;
  const sttUrl = (() => {
    try {
      return localStorage.getItem(STT_WS_KEY) || DEFAULT_STT_WS;
    } catch {
      return DEFAULT_STT_WS;
    }
  })();
  if (onPartial && typeof WebSocket === "function") {
    try {
      sttWs = await new Promise((resolve) => {
        const sock = new WebSocket(sttUrl);
        sock.binaryType = "arraybuffer";
        const timer = setTimeout(() => {
          try { sock.close(); } catch {}
          resolve(null);
        }, 300);
        sock.onopen = () => {
          clearTimeout(timer);
          resolve(sock);
        };
        sock.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
      });
      if (sttWs) {
        sttWs.onmessage = (ev) => {
          const raw = typeof ev.data === "string" ? ev.data : "";
          if (raw === "Done!") {
            doneResolve?.();
            doneResolve = null;
            return;
          }
          try {
            const data = raw ? JSON.parse(raw) : null;
            if (!data) return;
            const full = assembler.push(data);
            if (!full || full === lastStreamText) return;
            lastStreamText = full;
            onPartial(full);
          } catch {
            /* ignore non-JSON frames */
          }
        };
      }
    } catch {
      sttWs = null;
    }
  }

  // Fall back to the Tauri desktop recognizer only when no warm streaming daemon answered.
  if (!sttWs) {
    try {
      await tauri().invoke("dictate_start");
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(String(e || "The speech recognizer did not start."));
    }
  }

  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const mute = ctx.createGain();
  mute.gain.value = 0; // the microphone is never played back through the speakers
  let node = null;
  const forwardF32 = (buf) => {
    if (sttWs && sttWs.readyState === WebSocket.OPEN) {
      sttWs.send(buf);
      return;
    }
    const f32 = new Float32Array(buf);
    const out = new Uint8Array(f32.length * 2);
    const view = new DataView(out.buffer);
    for (let i = 0; i < f32.length; i += 1) {
      const v = Math.max(-1, Math.min(1, f32[i]));
      view.setInt16(i * 2, Math.round(v < 0 ? v * 0x8000 : v * 0x7fff), true);
    }
    tauri().invoke("dictate_push", { data: Array.from(out) }).catch(() => {});
  };
  if (ctx.audioWorklet && typeof AudioWorkletNode === "function") {
    try {
      await ctx.audioWorklet.addModule("./stt-worklet.js");
      node = new AudioWorkletNode(ctx, "iris-stt-processor");
      node.port.onmessage = (ev) => {
        const d = ev.data;
        if (!d) return;
        const level = Math.min(1, Math.max((d.rms || 0) * 4, (d.peak || 0) * 0.95));
        onLevel({ rms: d.rms || 0, peak: d.peak || 0, level, clipping: Boolean(d.clipping) });
        if (d.pcmF32) forwardF32(d.pcmF32);
      };
    } catch {
      node = null;
    }
  }
  if (!node) {
    const lowPass = makeLowPass(ctx.sampleRate);
    node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (ev) => {
      const input = ev.inputBuffer.getChannelData(0);
      onLevel(computeMicLevels(input));
      const filtered = lowPass(input);
      if (sttWs && sttWs.readyState === WebSocket.OPEN) {
        const ratio = ctx.sampleRate / RATE;
        const outLen = Math.floor(filtered.length / ratio);
        const f32 = new Float32Array(outLen);
        for (let i = 0; i < outLen; i += 1) f32[i] = filtered[Math.floor(i * ratio)];
        sttWs.send(f32.buffer);
      } else {
        const pcm = toPcm16(filtered, ctx.sampleRate);
        if (pcm.length) tauri().invoke("dictate_push", { data: Array.from(pcm) }).catch(() => {});
      }
    };
  }
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);

  const label = stream.getAudioTracks()[0]?.label || "";
  session = {
    stream,
    ctx,
    source,
    node,
    mute,
    label,
    sttWs,
    waitDone: () =>
      new Promise((resolve) => {
        doneResolve = resolve;
        setTimeout(() => {
          doneResolve = null;
          resolve();
        }, 1500);
      }),
    getStreamText: () => assembler.finalize() || lastStreamText,
    onFinal,
  };
  return label;
}

/** Stops recording and resolves with the words the recognizer heard (possibly empty). */
export async function stopDesktopDictation() {
  const s = session;
  session = null;
  if (s) {
    if (s.node?.port) s.node.port.onmessage = null;
    if ("onaudioprocess" in (s.node || {})) s.node.onaudioprocess = null;
    try { s.source.disconnect(); } catch {}
    try { s.node.disconnect(); } catch {}
    try { s.mute.disconnect(); } catch {}
    s.stream.getTracks().forEach((t) => t.stop());
    s.ctx.close().catch(() => {});
  }
  if (s?.sttWs) {
    const ws = s.sttWs;
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send("Done");
        await s.waitDone?.();
      }
      ws.close();
    } catch {}
    const out = String(s.getStreamText?.() || "").trim();
    s.onFinal?.(out);
    return out;
  }
  const text = await tauri().invoke("dictate_stop");
  const out = String(text || "");
  s?.onFinal?.(out);
  return out;
}
