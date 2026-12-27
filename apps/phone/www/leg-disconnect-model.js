/**
 * Pure helpers for disconnecting a command-line leg from the Legs sheet. The host keeps the saved state and marks
 * each leg it reports: disconnectable (a command-line leg) and disconnected (turned off in Iris). The phone only
 * splits the list, decides which rows get a Disconnect control, and words the result.
 */

/** Legs still in use, and legs disconnected in Iris. A missing list counts as no legs. */
export function splitLegsForSheet(legs) {
  const all = Array.isArray(legs) ? legs : [];
  return {
    live: all.filter((leg) => !leg.disconnected),
    off: all.filter((leg) => leg.disconnected),
  };
}

/** Only a command-line leg that is not already disconnected offers Disconnect. */
export function canDisconnect(leg) {
  return !!(leg && leg.disconnectable && !leg.disconnected);
}

/** The message the host expects for a Disconnect (disconnect true) or a Connect (false) tap. */
export function legChangeMessage(id, disconnect) {
  return { type: disconnect ? "leg_disconnect" : "leg_connect", leg: id };
}

/** What the Legs sheet says once the host has answered. */
export function legChangeNote(reply, label) {
  if (!reply?.ok) return reply?.detail || `Could not change ${label}.`;
  return reply.disconnected
    ? `${label} is disconnected. Iris will not use it.`
    : `${label} is connected again.`;
}
