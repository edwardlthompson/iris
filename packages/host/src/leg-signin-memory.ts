import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { irisDir } from "./pool-context.js";
import { jsonArray, readStateFile } from "./state-file.js";

/**
 * Legs that have been signed in at least once on this PC. A leg that was never signed in is "not set up", not
 * "authorization lost", so it never raises the red Reauthorize banner (an installed CLI alone is not a sign-in).
 */
function memoryFile(): string {
  return join(irisDir(), "legs-signed-in.json");
}

function readIds(file: string): string[] {
  // Rule R-02: the sign-in list is written back with a new id added, so an unreadable list is kept aside.
  return readStateFile(file, [] as string[], (text) =>
    jsonArray<unknown>(text).filter((v): v is string => typeof v === "string"),
  );
}

export function wasEverSignedIn(legId: string, file = memoryFile()): boolean {
  return readIds(file).includes(legId);
}

export function markSignedIn(legId: string, file = memoryFile()): void {
  const ids = readIds(file);
  if (ids.includes(legId)) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify([...ids, legId])}\n`, "utf8");
  } catch {
    /* read-only home: the leg simply stays "not set up" when it later goes off */
  }
}

/** Records a sign-in when the leg is on, and reports lost authorization only for a leg that was signed in before. */
export function signInLost(
  legId: string,
  on: boolean,
  installed: boolean,
  file = memoryFile(),
): boolean {
  if (on) {
    markSignedIn(legId, file);
    return false;
  }
  return installed && wasEverSignedIn(legId, file);
}
