import { readdir, stat } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

/** Letters that differ between two short names (insert, delete or change one letter at a time). */
export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + same);
    }
    prev = row;
  }
  return prev[b.length]!;
}

const countLines = (text: string): number => text.split(/\r?\n/).length;

/**
 * A note for the model when a whole-file write dropped a large part of a file that was already there. A model that
 * rewrites a file from a partial read loses the rest without knowing, and nothing else tells it.
 */
export function shrinkNote(clean: string, before: string, after: string): string {
  const was = countLines(before);
  const now = countLines(after);
  if (was < 40 || was - now < 15 || now >= was * 0.85) return "";
  return `\nNote: ${clean} had ${was} lines and now has ${now}, so this write dropped ${was - now}. If you meant to change only part of the file, re-read it and use edit_file.`;
}

const exists = async (path: string): Promise<boolean> => {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
};

const inRepo = (absRoot: string, path: string): string =>
  relative(absRoot, path).replace(/\\/g, "/");

/**
 * The first folder a write would create, when a folder whose name is a letter or two different already sits beside it
 * (`org/setherfeed` next to `org/aetherfeed`). A model that misspells a path creates a stray copy of the file in a
 * stray folder, and a build then finds the same class twice. Returns null when the write needs no new folder, or the
 * new folder looks deliberate. A plural of an existing name (`tests` beside `test`) is deliberate, and so is any
 * short name, where one letter off is common.
 */
export async function newFolderTypo(
  absRoot: string,
  absTarget: string,
): Promise<{ made: string; near: string } | null> {
  const folders = relative(absRoot, dirname(absTarget))
    .split(/[\\/]/)
    .filter((part) => part && part !== ".");
  let dir = absRoot;
  for (const name of folders) {
    const next = join(dir, name);
    if (await exists(next)) {
      dir = next;
      continue;
    }
    // `dir` exists, and `name` is the first folder this write creates.
    let siblings: string[];
    try {
      siblings = (await readdir(dir, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      return null;
    }
    const lower = name.toLowerCase();
    let best: { name: string; distance: number } | null = null;
    for (const sibling of siblings) {
      const other = sibling.toLowerCase();
      if (other === lower || other + "s" === lower || lower + "s" === other) continue;
      if (sibling.length < 4 || name.length < 4) continue;
      const allowed = Math.min(sibling.length, name.length) >= 8 ? 2 : 1;
      const distance = editDistance(other, lower);
      if (distance <= allowed && (!best || distance < best.distance))
        best = { name: sibling, distance };
    }
    return best
      ? { made: inRepo(absRoot, next), near: inRepo(absRoot, join(dir, best.name)) }
      : null;
  }
  return null;
}
