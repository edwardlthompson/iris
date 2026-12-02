/**
 * Keeps the screen awake while Iris is open. The PWA and the desktop app ask the page's Screen Wake Lock.
 * The Android app also sets the window flag in MainActivity. The system releases the lock when the page is
 * hidden, so the lock is asked for again when the page shows.
 */
import { keepAwakeOn, setKeepAwake } from "./desktop-permissions.js";

/**
 * The controller. Its wake lock, document and setting are passed in, so the rules test without a browser.
 * state() is "held", "waiting" (wanted but not held), "off" or "unsupported".
 */
export function createKeepAwake({ wakeLock, doc, enabled }) {
  const supported = typeof wakeLock?.request === "function";
  let sentinel = null;
  let pending = false;
  const wanted = () => enabled() && doc.visibilityState === "visible";

  // Letting go can fail if the lock is already gone. Either way nothing else needs to happen.
  const letGo = (s) => {
    Promise.resolve(s?.release?.()).catch(() => {});
  };

  async function hold() {
    if (!supported || sentinel || pending || !wanted()) return;
    pending = true;
    try {
      const s = await wakeLock.request("screen");
      // The page hid, or the setting went off, while the request was out: give the lock straight back.
      if (!wanted()) return letGo(s);
      sentinel = s;
      s.addEventListener?.("release", () => {
        if (sentinel === s) sentinel = null;
      });
    } catch {
      /* refused (battery saver, page not active): the next visibility change asks again */
    } finally {
      pending = false;
    }
  }

  function release() {
    const s = sentinel;
    sentinel = null;
    if (s) letGo(s);
  }

  function sync() {
    if (wanted()) void hold();
    else release();
  }

  return {
    sync,
    start() {
      doc.addEventListener("visibilitychange", sync);
      sync();
    },
    stop() {
      doc.removeEventListener("visibilitychange", sync);
      release();
    },
    state() {
      if (!supported) return "unsupported";
      if (sentinel) return "held";
      return enabled() ? "waiting" : "off";
    },
  };
}

let live = null;

/** Starts the page's wake lock. A second call does nothing. */
export function startKeepAwake() {
  if (live) return;
  live = createKeepAwake({
    wakeLock: globalThis.navigator?.wakeLock,
    doc: globalThis.document,
    enabled: () => keepAwakeOn(),
  });
  live.start();
}

/** Applies the Keep awake toggle now: the setting is saved, and the lock is taken or let go at once. */
export function setKeepAwakeEnabled(on) {
  setKeepAwake(on);
  live?.sync();
}
