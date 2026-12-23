/**
 * The per-run read cache. A repeat read of the same window answers "already read above (unchanged)" only while nothing
 * has changed that file since. Every change to a file forgets its windows, so the next read returns the text: an
 * edit, a write, a patch, and a failed edit (whose error tells the model to re-read). Keys are JSON so a path can hold
 * any character, and a repo's copy of a file stays apart from the locked repo's copy.
 */

function normalizePath(path: unknown): string {
  return String(path ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .toLowerCase();
}

function normalizeRepo(repo: unknown): string {
  return String(repo ?? "")
    .trim()
    .toLowerCase();
}

/** The cache key for one read: the repo ("" for the locked repo), the file, and the line window. */
export function readCacheKey(repo: unknown, path: unknown, start: unknown, count: unknown): string {
  return JSON.stringify([
    normalizeRepo(repo),
    normalizePath(path),
    String(start ?? ""),
    String(count ?? ""),
  ]);
}

function parseKey(key: string): [string, string] {
  try {
    const parts = JSON.parse(key) as unknown[];
    return [String(parts[0] ?? ""), String(parts[1] ?? "")];
  } catch {
    return ["", ""];
  }
}

/** Forgets every cached window of one file in one repo ("" for the locked repo). Other files stay cached. */
export function forgetReadsOf(seenReads: Set<string>, path: unknown, repo?: unknown): void {
  const wantRepo = normalizeRepo(repo);
  const wantPath = normalizePath(path);
  for (const key of seenReads) {
    const [keyRepo, keyPath] = parseKey(key);
    if (keyRepo === wantRepo && keyPath === wantPath) seenReads.delete(key);
  }
}
