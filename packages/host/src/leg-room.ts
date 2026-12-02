/** The part of a Claude usage reading that says whether the leg has quota left. */
export interface ClaudeRoomReading {
  sessionLeft: number;
  weekLeft: number;
}

/**
 * Whether the Claude leg's quota has room: a reading exists and neither the 5-hour nor the weekly window is used up.
 * With no reading the room is unknown, so the leg does not count as ready.
 */
export function claudeHasRoom(reading: ClaudeRoomReading | null | undefined): boolean {
  if (!reading) return false;
  return reading.sessionLeft > 0 && reading.weekLeft > 0;
}
