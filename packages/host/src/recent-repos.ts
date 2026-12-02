import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** How many recently locked repos the release watch follows. */
export const RECENT_REPOS_MAX = 10;

/** The list with `path` first. A repo appears once (case ignored), and the list keeps RECENT_REPOS_MAX. Pure. */
export function recordRecentRepo(list: string[], path: string): string[] {
  const k = path.toLowerCase();
  return [path, ...list.filter((p) => p.toLowerCase() !== k)].slice(0, RECENT_REPOS_MAX);
}

/** The saved list, or none when the file is missing or unreadable. */
export function readRecentRepos(file: string): string[] {
  try {
    const rows = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!Array.isArray(rows)) return [];
    return rows.filter((p): p is string => typeof p === "string").slice(0, RECENT_REPOS_MAX);
  } catch {
    return [];
  }
}

/** Records a repo the phone has locked to. A failed write does not stop the lock. */
export function rememberRepo(file: string, path: string): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(recordRecentRepo(readRecentRepos(file), path), null, 2));
  } catch {
    /* the repo is still locked; it just is not remembered */
  }
}
