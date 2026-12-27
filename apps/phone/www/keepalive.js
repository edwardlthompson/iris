/**
 * Keeps the link to the host alive while the page is open (Dec 2026: an idle tunnel socket was dropped, and the page sat on
 * "Reconnecting…" until the phone was back on the home network).
 *
 * The page sends {type:"ping"} every KEEPALIVE_MS, and the host answers {type:"pong"}. The host's answer is the proof that
 * this socket still works. Once it has answered, silence for DEAD_AFTER_MS means the link is gone, so onDead runs and the
 * page can close the socket and reconnect at once. A host that never answers (an older build) is never declared dead, so
 * nothing that worked before is cut off.
 */
export const KEEPALIVE_MS = 20_000;
export const DEAD_AFTER_MS = 45_000;

/**
 * @param {{ send: (msg: object) => void, onDead: () => void, intervalMs?: number, deadAfterMs?: number }} opts
 */
export function createKeepAlive({
  send,
  onDead,
  intervalMs = KEEPALIVE_MS,
  deadAfterMs = DEAD_AFTER_MS,
}) {
  let timer = null;
  let answered = false;
  let silentMs = 0;

  function stop() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  return {
    start() {
      stop();
      silentMs = 0;
      timer = setInterval(() => {
        silentMs += intervalMs;
        if (answered && silentMs >= deadAfterMs) {
          stop();
          onDead();
          return;
        }
        send({ type: "ping" });
      }, intervalMs);
    },
    stop,
    /** The host answered a ping. From now on silence counts. */
    pong() {
      answered = true;
      silentMs = 0;
    },
    /** Any frame from the host, so a busy link is never mistaken for a dead one. */
    heard() {
      silentMs = 0;
    },
    running() {
      return timer !== null;
    },
  };
}
