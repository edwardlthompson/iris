import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * The release watch as a Settings switch (Sprint 31, row 52). Off unless the owner switches it on: the saved choice
 * lives in a JSON file, and the watch starts and stops with the switch. The IRIS_RELEASE_WATCH variable no longer
 * decides it.
 */

export interface ReleaseWatchSwitchOpts {
  /** The JSON file that keeps the saved choice: {"enabled": boolean}. */
  stateFile: string;
  /** Starts the watch and returns the function that stops it. */
  start: () => () => void;
  log?: ((line: string) => void) | undefined;
}

export interface ReleaseWatchSwitch {
  status(): { on: boolean };
  /** Starts the watch when the saved choice is on. Call once at host start. */
  resume(): void;
  /** Saves the choice, then starts or stops the watch. Returns the new status. */
  set(enabled: boolean): { on: boolean };
}

/** The saved choice. A missing or unreadable file means off. */
export function readReleaseWatchChoice(file: string): boolean {
  try {
    return (JSON.parse(readFileSync(file, "utf8")) as { enabled?: unknown }).enabled === true;
  } catch {
    return false;
  }
}

function saveReleaseWatchChoice(file: string, enabled: boolean): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify({ enabled })}\n`, "utf8");
  renameSync(temp, file);
}

export function createReleaseWatchSwitch(opts: ReleaseWatchSwitchOpts): ReleaseWatchSwitch {
  let stop: (() => void) | null = null;
  const status = () => ({ on: stop !== null });
  const apply = (on: boolean) => {
    if (on && stop === null) stop = opts.start();
    else if (!on && stop !== null) {
      const halt = stop;
      stop = null;
      halt();
    }
  };
  return {
    status,
    resume() {
      if (readReleaseWatchChoice(opts.stateFile)) apply(true);
    },
    set(enabled) {
      try {
        saveReleaseWatchChoice(opts.stateFile, enabled);
      } catch (err) {
        opts.log?.(`release watch: the choice was not saved (${String(err)})`);
      }
      apply(enabled);
      return status();
    },
  };
}
