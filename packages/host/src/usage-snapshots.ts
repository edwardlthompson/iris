import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";

/** A program's own meter, as its app showed it at a time while the app was open. */
export type LastSeen = {
  at: number;
  h5Left: number | null;
  d7Left: number | null;
  reset5h: string | null;
  reset7d: string | null;
};

export type SnapshotState = Record<string, LastSeen>;

export type MeterReading = {
  id: string;
  h5Left?: number | null;
  d7Left?: number | null;
  reset5h?: string | null;
  reset7d?: string | null;
};

const finite = (v: number | null | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/** Keeps each reading that has a number, replacing the one before it. A reading with no number is ignored. */
export function rememberReadings(
  state: SnapshotState,
  readings: MeterReading[],
  now: number,
): SnapshotState {
  const next: SnapshotState = { ...state };
  for (const r of readings) {
    const h5Left = finite(r.h5Left);
    const d7Left = finite(r.d7Left);
    if (h5Left === null && d7Left === null) continue;
    next[r.id] = {
      at: now,
      h5Left,
      d7Left,
      reset5h: r.reset5h ?? null,
      reset7d: r.reset7d ?? null,
    };
  }
  return next;
}

const LastSeenSchema = z.object({
  at: z.number(),
  h5Left: z.number().nullable(),
  d7Left: z.number().nullable(),
  reset5h: z.string().nullable(),
  reset7d: z.string().nullable(),
});

function load(file: string): SnapshotState {
  if (!existsSync(file)) return {};
  try {
    const parsed = z
      .record(z.string(), LastSeenSchema)
      .safeParse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/**
 * The last meter reading each program showed while its app was open, kept in the state folder.
 * The reading keeps its time, so the phone can say how old it is.
 */
export function createUsageSnapshotStore(
  file: string = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "usage-snapshots.json"),
) {
  let state = load(file);
  return {
    remember(readings: MeterReading[], now: number = Date.now()): void {
      const before = JSON.stringify(state);
      state = rememberReadings(state, readings, now);
      if (JSON.stringify(state) === before) return;
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, "utf8");
      } catch {
        // Best effort: the reading still shows for this run.
      }
    },
    lastSeen(id: string): LastSeen | null {
      return state[id] ?? null;
    },
  };
}
