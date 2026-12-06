/** The part of a Claude usage reading that says whether the leg has quota left. */
export interface ClaudeRoomReading {
  /** Null when the 5-hour window was not reported; an unknown window does not block the leg. */
  sessionLeft: number | null;
  /** Null when the weekly window was not reported. */
  weekLeft: number | null;
}

/**
 * Whether the Claude leg's quota has room: a reading exists and no reported window is used up.
 * A null window is unknown, not empty, so it does not block the leg. With no reading at all the
 * room is unknown, so the leg does not count as ready.
 */
export function claudeHasRoom(reading: ClaudeRoomReading | null | undefined): boolean {
  if (!reading) return false;
  return (reading.sessionLeft ?? 1) > 0 && (reading.weekLeft ?? 1) > 0;
}
