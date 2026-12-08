/** How long the second Back press still leaves the app. */
export const EXIT_ARM_MS = 2200;

/**
 * The next thing Back should close inside Bots, outermost first.
 * "none" means Back is not inside a chatbot, so the app may leave.
 */
export function botsBackStep(state) {
  if (state.voiceOpen) return "close-voice";
  if (state.moreOpen) return "close-more";
  if (state.filesOpen) return "close-files";
  if (state.routineEditing) return "close-routine-edit";
  if (state.routinesOpen) return "close-routines";
  if (state.editing) return "cancel-edit";
  if (state.mobileView === "detail") return "show-list";
  return "none";
}

/**
 * The first press arms exit. A second press before the window ends leaves.
 * A press after the window starts the wait again.
 */
export function nextExitArm(armedAt, now, windowMs = EXIT_ARM_MS) {
  if (typeof armedAt === "number" && now >= armedAt && now - armedAt < windowMs) {
    return { leave: true, armedAt: null };
  }
  return { leave: false, armedAt: now };
}
