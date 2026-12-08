import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Inspect git diff on modified files right before concluding a turn to catch conflict markers
 * or accidental debug leftovers.
 */
export async function inspectEndOfTurnDiff(
  modifiedPaths: string[],
  root: string,
): Promise<string[]> {
  if (!modifiedPaths.length) return [];
  const warnings: string[] = [];
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["diff", "--unified=0", "--", ...modifiedPaths.slice(0, 15)],
      { cwd: resolve(root), windowsHide: true, timeout: 6_000, maxBuffer: 1_000_000 },
    );
    const added = stdout.split(/\r?\n/).filter((l) => l.startsWith("+") && !l.startsWith("+++"));
    if (added.some((l) => /^(\+<<<<<<<|\+=======|\+>>>>>>>)/.test(l))) {
      warnings.push("Conflict markers detected in modified diff.");
    }
    if (
      added.some((l) => /\bconsole\.log\(/.test(l)) &&
      !modifiedPaths.some((p) => /\.test\.|cli|script/i.test(p))
    ) {
      warnings.push("Added console.log() in non-test source.");
    }
  } catch {
    /* non-git repo or clean */
  }
  return warnings;
}
