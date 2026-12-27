// The host's current Model Ladder snapshot. Each app bundles the copy it was built with, which goes stale, so the Model
// Ladder asks the host for the one it reads for routing, over the link the apps already keep. A closed link or a silent
// host never makes the ladder wait: it draws the bundled copy.

let requester = null;
let waiting = null;

/** boot.js passes the function that sends the request. It returns false when the link is not open. */
export function setLadderSnapshotRequester(fn) {
  requester = typeof fn === "function" ? fn : null;
}

/** Resolves with the host's snapshot. Resolves null at once when the link is closed, or after `timeoutMs` with no reply. */
export function requestLiveLadderSnapshot(timeoutMs = 2000) {
  if (!requester) return Promise.resolve(null);
  return new Promise((resolve) => {
    const me = (snapshot) => {
      clearTimeout(timer);
      if (waiting === me) waiting = null;
      resolve(snapshot ?? null);
    };
    const timer = setTimeout(() => {
      if (waiting === me) waiting = null;
      resolve(null);
    }, timeoutMs);
    waiting = me;
    if (!requester()) me(null);
  });
}

/**
 * Whether this app asks the host for its snapshot. Only the desktop app does: its copy is bundled and nothing refreshes it.
 * Android takes each new copy with the host's UI sync, and the browser loads it from the host on each visit.
 */
export function needsHostSnapshot({ desktop = false, capacitor = false } = {}) {
  return Boolean(desktop) && !capacitor;
}

/** boot.js passes each host reply here. A reply nothing asked for is dropped. */
export function deliverLiveLadderSnapshot(snapshot) {
  const done = waiting;
  waiting = null;
  done?.(snapshot);
}
