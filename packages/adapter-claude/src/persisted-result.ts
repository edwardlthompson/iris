import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";

/** Most of a saved result the live feed shows. The rest stays in the file. */
export const PERSISTED_SHOW_LIMIT = 200_000;

/** A saved result bigger than this is not read back at all. */
const PERSISTED_FILE_LIMIT = 5_000_000;

/**
 * The notice Claude Code leaves in place of a background MCP result over 50,000 characters: it names the file the
 * result was written to. The wording is "saved to", "written to" or "stored in", followed by an absolute path.
 */
const NOTICE =
  /\b(?:saved|written|stored)\s+(?:to|at|in)\s*:?\s*["']?((?:[A-Za-z]:[\\/]|\/)[^\s"'<>|]+)/i;

/**
 * The text of the file a tool result points to, when the result is such a notice. Only files under the Claude
 * Code config folder are read, so a model's own text cannot make the feed open any other file. Returns null for
 * any other result, a missing file, or a file that is too large.
 */
export function readPersistedResult(
  text: string,
  root = join(homedir(), ".claude"),
): string | null {
  const match = NOTICE.exec(text);
  if (!match?.[1]) return null;
  const file = resolve(match[1].replace(/[.,;)\]]+$/, ""));
  const base = `${resolve(root)}${sep}`;
  if (!file.toLowerCase().startsWith(base.toLowerCase())) return null;
  try {
    const info = statSync(file);
    if (!info.isFile() || info.size > PERSISTED_FILE_LIMIT) return null;
    return readFileSync(file, "utf8").slice(0, PERSISTED_SHOW_LIMIT);
  } catch {
    return null;
  }
}
