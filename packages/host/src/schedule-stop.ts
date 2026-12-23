import { isFailureStopReason } from "./prompt-failure-log.js";

/**
 * The error a scheduled run should report when the model stopped before the work was done, or undefined when it finished.
 * A stopped turn still returns text (a summary, or a "Stopped:" line), but a finished reply can start with "Stopped:"
 * too, so only the structured stop reason decides (the same rule as pool-climb-handoff.ts).
 */
export function scheduledStopMessage(reply: {
  text: string;
  stopReason: string | undefined;
}): string | undefined {
  if (!isFailureStopReason(reply.stopReason)) return undefined;
  const text = reply.text.trim();
  if (text.startsWith("Stopped")) return text;
  const detail = text ? ` ${text.slice(0, 300)}` : "";
  return `Stopped before finishing (${reply.stopReason ?? "unknown"}).${detail}`;
}
