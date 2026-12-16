// The release celebration on the phone (Sprint 28, row 34): confetti, a synthesised cheer, and the feed line.
// In-app only. Nothing here reaches a notification, so the lock screen never shows a release.
import {
  CELEBRATE_MS,
  cheerNotes,
  confettiPieces,
  failureNote,
  finishedNote,
  parseTags,
  planCelebration,
  rememberTag,
} from "./celebrate-logic.js";

const STORE_KEY = "iris.celebrated";

/**
 * The celebrator. Its page parts are passed in, so the same code runs in the app and in tests. Each default reads the
 * page. Pass `audioCtor: null` to run without sound.
 */
export function createCelebrator(parts = {}) {
  const doc = parts.doc ?? document;
  const win = parts.win ?? window;
  const storage = "storage" in parts ? parts.storage : (typeof localStorage !== "undefined" ? localStorage : null);
  const status = parts.status ?? (() => {});
  const audioCtor = "audioCtor" in parts ? parts.audioCtor : win.AudioContext || win.webkitAudioContext || null;

  let tags = readTags();
  let waiting = null;
  let audio = null;
  let tapNoted = false;

  function readTags() {
    try {
      return parseTags(storage?.getItem(STORE_KEY) ?? "[]");
    } catch {
      return [];
    }
  }

  function writeTags(list) {
    try {
      storage?.setItem(STORE_KEY, JSON.stringify(list));
    } catch {
      /* storage refused: the host sends each release once anyway */
    }
  }

  /** Confetti over the whole app for CELEBRATE_MS. Skipped when the person asks for less motion unless forced. */
  function burst(force = false) {
    if (!force && win.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    const canvas = doc.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: "9999",
    });
    doc.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.remove();
      return;
    }
    const w = win.innerWidth;
    const h = win.innerHeight;
    const dpr = win.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const pieces = confettiPieces(140, Math.random);
    const started = performance.now();
    const frame = (now) => {
      const t = (now - started) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        ctx.save();
        ctx.translate((p.x + p.vx * t) * w, (p.y + p.vy * t) * h);
        ctx.rotate(p.spin * t);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      if (now - started < CELEBRATE_MS) win.requestAnimationFrame(frame);
      else canvas.remove();
    };
    win.requestAnimationFrame(frame);
  }

  /** The cheer, scheduled on a Web Audio context. When the page will not let it play, it says so once. */
  function cheer() {
    if (!audioCtor) return;
    void (async () => {
      try {
        audio ??= new audioCtor();
        if (audio.state === "suspended") await audio.resume();
        if (audio.state !== "running") throw new Error("audio is not running");
      } catch {
        if (!tapNoted) {
          tapNoted = true;
          status("Tap the screen to hear the cheer.");
        }
        return;
      }
      const t0 = audio.currentTime;
      for (const note of cheerNotes()) {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = "triangle";
        osc.frequency.value = note.freq;
        gain.gain.setValueAtTime(0, t0 + note.start);
        gain.gain.linearRampToValueAtTime(note.gain, t0 + note.start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.start + note.dur);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(t0 + note.start);
        osc.stop(t0 + note.start + note.dur + 0.05);
      }
    })();
  }

  function play(event) {
    tags = rememberTag(tags, event);
    writeTags(tags);
    status(finishedNote(event));
    burst(Boolean(event?.force));
    cheer();
  }

  /** A release event from the host. A failure is only a feed line; a finish plays now, or on the next foreground. */
  function onRelease(event) {
    if (event?.outcome === "failed") {
      status(failureNote(event));
      return;
    }
    const plan = planCelebration({ event, tags, hidden: Boolean(doc.hidden) });
    if (plan.action === "wait") waiting = event;
    else if (plan.action === "play") play(event);
  }

  /** The app came back to the front: play the celebration that was held while it was in the background. */
  function onForeground() {
    if (doc.hidden || !waiting) return;
    const event = waiting;
    waiting = null;
    if (planCelebration({ event, tags, hidden: false }).action === "play") play(event);
  }

  doc.addEventListener("visibilitychange", onForeground);
  return { onRelease, onForeground };
}
