import { publishTurnNotice } from "./turn-notice.js";

export interface WatchTurnOptions {
  leg: "antigravity" | "cursor";
  title: string;
  modelLabel: string;
  isBusy: () => Promise<boolean>;
  readLatestAssistantReply: () => string | null;
  onSettled: (payload: { leg: string; model: string; text: string }) => void;
  pollMs?: number;
  maxWaitMs?: number;
}

/**
 * Waits until an async IDE agent (Antigravity or Cursor) has genuinely finished its final reply
 * (3 consecutive non-busy checks after work started) before emitting a single completion notice.
 * Each call watches one run with its own timer, so a second run on the same leg does not cancel it.
 */
export function watchIdeTurnCompletion(opts: WatchTurnOptions): void {
  const pollMs = opts.pollMs ?? 2000;
  const maxWaitMs = opts.maxWaitMs ?? 20 * 60_000;
  const startedAt = Date.now();
  const baselineReply = opts.readLatestAssistantReply() || "";
  let sawBusy = false;
  let idleStreak = 0;
  let polling = false;

  const stop = () => clearInterval(timer);

  const timer = setInterval(() => {
    if (polling) return;
    if (Date.now() - startedAt > maxWaitMs) {
      stop();
      return;
    }
    polling = true;
    void opts
      .isBusy()
      .then((busy) => {
        const elapsed = Date.now() - startedAt;
        if (busy) {
          sawBusy = true;
          idleStreak = 0;
          return;
        }
        // Give the IDE up to 6s after Enter to enter its busy state before counting idle polls.
        if (!sawBusy && elapsed < 6000) return;
        idleStreak += 1;
        if (idleStreak < 3) return;
        stop();
        const latest = opts.readLatestAssistantReply() || "";
        const body =
          latest && latest !== baselineReply
            ? latest.replace(/\s+/g, " ").trim().slice(0, 180)
            : `${opts.modelLabel} finished`;
        publishTurnNotice(opts.title, body);
        opts.onSettled({ leg: opts.leg, model: opts.modelLabel, text: body });
      })
      .catch(() => {
        /* ignore transient probe errors */
      })
      .finally(() => {
        polling = false;
      });
  }, pollMs);
}
