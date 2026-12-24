import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dispatchChannelAlert } from "./channel-bridge.js";
import { irisHome } from "./iris-home.js";

export interface TurnNoticeOptions {
  /**
   * Show the Windows balloon. Default true. Pass false for background noise
   * (heartbeat, scheduled and routine runs, digests) so only permission prompts,
   * chat replies and failed turns raise a Windows notification.
   * Channel alerts (Discord, Slack, and so on) are sent either way.
   */
  desktop?: boolean;
}

/** The Windows tray polls this file and shows a balloon with the Iris mark, and forwards to configured channels. */
export function publishTurnNotice(title: string, body: string, opts: TurnNoticeOptions = {}): void {
  if (opts.desktop !== false) {
    const dir = irisHome();
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "notify.json"), JSON.stringify({ title, body, at: Date.now() }));
    } catch {
      /* the phone notification still fires */
    }
  }
  void dispatchChannelAlert(title, body);
}
