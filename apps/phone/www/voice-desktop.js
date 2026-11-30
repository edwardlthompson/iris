/**
 * Desktop dictation. The microphone chosen in the picker is recorded here, the audio goes to the
 * Windows speech recognizer through the Iris desktop app (packaging/windows/dictate.ps1), and the
 * words come back when dictation stops. No account and no network speech service.
 */

const KEY = "iris.micDevice";
const RATE = 16000;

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

/** How loud a block of samples is: 0 for silence, 1 for loud speech or more. */
export function levelOf(samples) {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.min(1, Math.sqrt(sum / samples.length) * 4);
}

/**
 * Starts recording from `deviceId` (or the system default). `onLevel` gets a 0..1 loudness while
 * recording. Resolves with the name of the microphone in use.
 */
export async function startDesktopDictation({ deviceId = null, onLevel = () => {} } = {}) {
  if (session) return session.label;
  const media = globalThis.navigator?.mediaDevices;
  if (!media?.getUserMedia) throw new Error("This PC does not give Iris access to a microphone.");
  const audio = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true };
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

  // The recognizer starts first, so no audio is sent before it is ready.
  try {
    await tauri().invoke("dictate_start");
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error(String(e || "The speech recognizer did not start."));
  }

  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const lowPass = makeLowPass(ctx.sampleRate);
  const mute = ctx.createGain();
  mute.gain.value = 0; // the microphone is never played back through the speakers
  node.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0);
    onLevel(levelOf(input));
    const pcm = toPcm16(lowPass(input), ctx.sampleRate);
    if (pcm.length) tauri().invoke("dictate_push", { data: Array.from(pcm) }).catch(() => {});
  };
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);

  const label = stream.getAudioTracks()[0]?.label || "";
  session = { stream, ctx, source, node, mute, label };
  return label;
}

/** Stops recording and resolves with the words the recognizer heard (possibly empty). */
export async function stopDesktopDictation() {
  const s = session;
  session = null;
  if (s) {
    s.node.onaudioprocess = null;
    s.source.disconnect();
    s.node.disconnect();
    s.mute.disconnect();
    s.stream.getTracks().forEach((t) => t.stop());
    s.ctx.close().catch(() => {});
  }
  const text = await tauri().invoke("dictate_stop");
  return String(text || "");
}
