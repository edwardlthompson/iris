/**
 * Shared green -> yellow -> red VU clipping mic meter (STT-08).
 * Works across Code (`#text`), every Bot (`#botsCompInput`), and Audio voice recording.
 */

export const CLIP_THRESHOLD = 0.98;

/** Compute RMS, true peak, normalized 0..1 bar level, and clipping flag for float samples. */
export function computeMicLevels(samples) {
  if (!samples?.length) return { rms: 0, peak: 0, level: 0, clipping: false };
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sum += v * v;
    const abs = v < 0 ? -v : v;
    if (abs > peak) peak = abs;
  }
  const rms = Math.sqrt(sum / samples.length);
  // Display level favors peak responsiveness for clipping awareness while remaining lively on speech.
  const level = Math.min(1, Math.max(rms * 4, peak * 0.95));
  return { rms, peak, level, clipping: peak >= CLIP_THRESHOLD };
}

export function micZoneOf(level) {
  if (level >= 0.88) return "red";
  if (level >= 0.65) return "yellow";
  return "green";
}

export function micMeterHtml(id = "uxMicMeter") {
  return (
    `<div class="uxMicMeterWrap" id="${id}" hidden>` +
    `<div class="uxMicMeter" role="meter" aria-label="Microphone level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">` +
    `<div class="uxMicMeterFill"></div>` +
    `<div class="uxMicPeak"></div>` +
    `</div>` +
    `<span class="uxMicClip" hidden>CLIP</span>` +
    `</div>`
  );
}

export function createMicMeterController(wrapEl) {
  let peakHold = 0;
  let peakHoldUntil = 0;
  let clipUntil = 0;

  return {
    show(on) {
      if (!wrapEl) return;
      wrapEl.hidden = !on;
      if (!on) {
        peakHold = 0;
        clipUntil = 0;
        this.update({ level: 0, peak: 0, clipping: false });
      }
    },
    update(reading, now = Date.now()) {
      if (!wrapEl) return;
      const level =
        typeof reading === "number"
          ? Math.max(0, Math.min(1, reading))
          : Math.max(0, Math.min(1, Number(reading?.level ?? reading?.peak ?? 0)));
      const peak = typeof reading === "number" ? level : Math.max(level, Math.min(1, Number(reading?.peak ?? 0)));
      const clipping =
        typeof reading === "object" && reading !== null
          ? Boolean(reading.clipping || peak >= CLIP_THRESHOLD)
          : peak >= CLIP_THRESHOLD;

      if (peak >= peakHold || now > peakHoldUntil) {
        peakHold = peak;
        peakHoldUntil = now + 900;
      }
      if (clipping) clipUntil = now + 1200;

      const fill = wrapEl.querySelector(".uxMicMeterFill");
      const meter = wrapEl.querySelector(".uxMicMeter");
      const tick = wrapEl.querySelector(".uxMicPeak");
      const clip = wrapEl.querySelector(".uxMicClip");
      const pct = Math.round(level * 100);
      if (fill) fill.style.width = `${pct}%`;
      if (meter) meter.setAttribute("aria-valuenow", String(pct));
      if (tick) tick.style.left = `${Math.min(99, Math.round(peakHold * 100))}%`;
      if (clip) clip.hidden = now >= clipUntil;
    },
  };
}
