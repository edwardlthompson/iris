/**
 * Full-duplex Web Audio RMS Voice Activity Detector (VAD) + instant barge-in controller (B-024, B-026).
 */
export function createVadSession({
  threshold = 0.035,
  silenceMs = 1100,
  onSpeechStart,
  onSpeechEnd,
  onLevel,
} = {}) {
  let stream = null;
  let ctx = null;
  let rafId = null;
  let speaking = false;
  let lastLoudAt = 0;
  let active = false;

  async function start() {
    if (active) return true;
    const media = globalThis.navigator?.mediaDevices;
    if (!media?.getUserMedia || typeof AudioContext === "undefined") return false;
    try {
      stream = await media.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      active = true;
      const tick = () => {
        if (!active) return;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        onLevel?.(rms);
        const now = Date.now();
        if (rms >= threshold) {
          lastLoudAt = now;
          if (!speaking) {
            speaking = true;
            onSpeechStart?.(rms);
          }
        } else if (speaking && now - lastLoudAt >= silenceMs) {
          speaking = false;
          onSpeechEnd?.();
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      return true;
    } catch {
      stop();
      return false;
    }
  }

  function stop() {
    active = false;
    speaking = false;
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    stream?.getTracks?.().forEach((t) => t.stop());
    stream = null;
    ctx?.close?.().catch?.(() => {});
    ctx = null;
  }

  return { start, stop, isActive: () => active, isSpeaking: () => speaking };
}

/** Pure helper computing RMS amplitude for tests or external PCM frames. */
export function computeRms(samples) {
  if (!samples?.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}
