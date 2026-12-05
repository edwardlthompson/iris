import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The last Venice model list the host got from Venice, kept on disk. When Venice cannot be reached, the pool models
 * come from this list rather than the short fallback, so the models the key can reach stay on the ladder.
 */

const FILE = "venice-models.json";

/** The Iris state folder: IRIS_HOME, else ~/.iris, as the other host files use. */
export function veniceHome(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

/** The saved list, or none when no list was saved or the file is damaged. */
export function recallVeniceModels(home: string): string[] {
  try {
    const parsed = JSON.parse(readFileSync(join(home, FILE), "utf8")) as { models?: unknown };
    if (!Array.isArray(parsed.models)) return [];
    return parsed.models.filter((id): id is string => typeof id === "string" && id.length > 0);
  } catch {
    return [];
  }
}

/** Saves a non-empty live list. An empty list never replaces the saved one, and a failed write is ignored. */
export function rememberVeniceModels(home: string, models: string[]): void {
  if (models.length === 0) return;
  if (sameList(recallVeniceModels(home), models)) return;
  try {
    mkdirSync(home, { recursive: true });
    const file = join(home, FILE);
    writeFileSync(
      `${file}.tmp`,
      JSON.stringify({ savedAt: new Date().toISOString(), models }, null, 2),
      "utf8",
    );
    renameSync(`${file}.tmp`, file);
  } catch {
    // The saved list is a fallback only. A snapshot must not fail because the disk refused the copy.
  }
}

/** The live list when Venice gave one, else the saved list. */
export function chooseVeniceModels(live: string[], saved: string[]): string[] {
  return live.length > 0 ? live : saved;
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
