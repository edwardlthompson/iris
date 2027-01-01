/** What the phone's run card can see: Iris's own turn, and other apps Iris can also see. */
export type BusySources = {
  /** Prompts Iris is handling now, from the send until the reply. */
  turnsInFlight: number;
  /** The stage the run card shows while a prompt is handled. */
  promptStage: string | null;
  /** Cursor's own window reports a running agent. Not an Iris turn. */
  cursorWindowBusy: boolean;
  /** Antigravity's own window or transcript reports a running turn. Not an Iris turn. */
  antigravityBusy: boolean;
  /** Claude Code sessions running outside Iris, such as the desktop app or a terminal. Not Iris turns. */
  claudeSessionsOutside: number;
  /** The owner pressed Stop on the turn that is still running. The card drops at once and stays down. */
  stopRequested?: boolean;
};

/**
 * Whether the phone's run card stays up. It follows Iris's own turn only, so another app's busy window cannot
 * keep "turn still going" on after Iris's reply has ended. Those apps still appear in the runner list.
 */
export function cardBusy(sources: BusySources): boolean {
  if (sources.stopRequested) return false;
  return sources.turnsInFlight > 0 || sources.promptStage !== null;
}
