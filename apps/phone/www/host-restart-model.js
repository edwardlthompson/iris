/** Decides what the phone does with the host's reply to a Restart Host request. Pure, so it can be tested. */

/** How many times the phone tries to reconnect and pair again after the host restarts. */
export const RESTART_RECONNECT_TRIES = 60;

/** The wait before each reconnect try: starts at 1 s and grows to 4 s, so a slow host start still gets reached. */
export function restartReconnectDelay(attempt) {
  return Math.min(1000 + attempt * 500, 4000);
}

/**
 * The next step for a `host_restart_result` reply:
 * "restarting" (reconnect now), "confirm" (a turn is running: ask the person), or "failed".
 */
export function hostRestartStep(msg) {
  if (msg?.ok === true) return "restarting";
  if (msg?.reason === "turn_running") return "confirm";
  return "failed";
}

/**
 * The banner text for each phase of a restart the phone is waiting on. "done" is the success line shown after the phone
 * pairs again. Failures use hostRestartFailureText, since they depend on the host's reason.
 */
export function restartBannerText(phase, attempt = 0) {
  if (phase === "asking") return "Asking the host to restart…";
  if (phase === "restarting") return "The host is restarting. Iris will reconnect on its own.";
  if (phase === "reconnecting") {
    return `Waiting for the host to come back (try ${attempt + 1} of ${RESTART_RECONNECT_TRIES})…`;
  }
  if (phase === "done") return "Host restarted. Reconnected.";
  if (phase === "cancelled") return "Host restart cancelled.";
  return "";
}

/** The line shown when the host refused or cannot restart itself. */
export function hostRestartFailureText(msg) {
  if (msg?.reason === "not_offered") {
    return "This host cannot restart itself yet. Restart it on the computer.";
  }
  return "Host restart failed. Restart it on the computer.";
}
