import { resetIn, type ClaudeUsageReading } from "@iris/adapter-claude";

export interface ClaudeUsageRowInput {
  /** The latest reading: live, or the last one kept and marked stale. Null when none is kept. */
  reading: ClaudeUsageReading | null;
  /** Claude Code is set up on this PC: a login or stored credentials are present. */
  claudeAuthed: boolean;
  /** Lines such as "Opus out of credits, retry in 5 min". */
  holds: readonly string[];
  now: number;
}

/** The Claude Code row of the usage meter, as the phone reads it. */
export interface ClaudeUsageRow {
  id: string;
  program: string;
  label: string;
  name: string;
  models: string;
  h5Left: number | null;
  d7Left: number | null;
  reset5h: string | null;
  reset7d: string | null;
  h5Disabled: boolean;
  stale: boolean;
  /** When the reading behind the figures was taken, in epoch milliseconds. */
  asOf: number | null;
}

/**
 * The Claude Code row. The reset text is counted from `now` each time the row is built, so it moves, while the
 * stored times stay absolute. A kept reading is marked stale and carries its time, so the phone can show its age.
 */
export function claudeUsageRow({
  reading,
  claudeAuthed,
  holds,
  now,
}: ClaudeUsageRowInput): ClaudeUsageRow | null {
  if (!reading && !claudeAuthed) return null;
  const pct = (v: number | null): string => (v == null ? "?" : `${v}%`);
  const readingText = reading
    ? `Session ${pct(reading.sessionLeft)} left · week ${pct(reading.weekLeft)} left${reading.stale ? " (last reading)" : ""}`
    : "Pro · sign in with the Claude Code CLI to load remaining tokens";
  return {
    id: "claude",
    program: "claude",
    label: "Claude Code",
    name: "Claude Code",
    models: [readingText, ...holds].join(" · "),
    h5Left: reading ? reading.sessionLeft : null,
    d7Left: reading ? reading.weekLeft : null,
    reset5h: reading ? resetIn(reading.reset5h, now) : null,
    reset7d: reading ? resetIn(reading.reset7d, now) : null,
    h5Disabled: !reading,
    stale: reading?.stale ?? false,
    asOf: reading ? reading.fetchedAt : null,
  };
}
