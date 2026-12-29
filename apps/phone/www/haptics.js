import { nativePlugin } from "./native-link.js";

/** The haptic each app event plays. The Android side maps each kind to a system feedback constant. */
const KIND_BY_EVENT = {
  send: "send",
  turn_start: "select",
  turn_complete: "done",
  turn_failover: "attention",
  tool_approval: "attention",
  approval: "attention",
  needs_you: "attention",
  error: "error",
  stop: "stop",
  select: "select",
  schedule_alert: "attention",
};

const KINDS = new Set(Object.values(KIND_BY_EVENT));

/** The haptic kind for an app event, or null when the event plays nothing. */
export function hapticKindFor(event) {
  return Object.prototype.hasOwnProperty.call(KIND_BY_EVENT, event) ? KIND_BY_EVENT[event] : null;
}

/** Plays one haptic in the Android app. Resolves true when the native side took it, and never throws. */
export async function playHaptic(kind) {
  if (!KINDS.has(kind)) return false;
  const p = nativePlugin();
  if (!p) return false;
  try {
    await p.haptic({ kind });
    return true;
  } catch {
    return false;
  }
}
