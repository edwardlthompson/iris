/**
 * The phone's keep-going toggle (goal mode, A-028): the label the Ctrl+K list shows, and the prefs message that flips it.
 * The host saves the value with the other device prefs and sends it back on every prefs broadcast.
 */

/** The label for the current state. An unknown state reads as off, which is the host's default. */
export function keepGoingLabel(on) {
  return on === true
    ? "Keep going until checks pass: on (turn off)"
    : "Keep going until checks pass: off (turn on)";
}

/** The prefs message that changes the state to the other one. Only "on" is true; anything else counts as off. */
export function keepGoingMessage(currentlyOn) {
  return { type: "prefs", goal: currentlyOn !== true };
}

/** The label for the auto-commit setting (A-055): a passing check commits the files the turn changed. */
export function autoCommitLabel(on) {
  return on === true
    ? "Commit verified edits: on (turn off)"
    : "Commit verified edits: off (turn on)";
}

/** The prefs message that flips the auto-commit setting. Only "on" is true. */
export function autoCommitMessage(currentlyOn) {
  return { type: "prefs", autoCommit: currentlyOn !== true };
}

/** The label for fast mode (A-098): a model with a fast variant in the list runs that variant. */
export function fastModeLabel(on) {
  return on === true
    ? "Fast model where one exists: on (turn off)"
    : "Fast model where one exists: off (turn on)";
}

/** The prefs message that flips fast mode. Only "on" is true. */
export function fastModeMessage(currentlyOn) {
  return { type: "prefs", fast: currentlyOn !== true };
}
