import { execFile } from "node:child_process";
import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { retryTransient } from "./fs-transient.js";
import { applyEditPairs, silentRemovals, type EditPair } from "./pool-edit-match.js";
import { runPostEditDiagnostics } from "./pool-diagnostics.js";
import { computeExportBlastRadiusCard } from "./supervisor/blast-radius.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);
const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", "target", ".next", "coverage"]);

/** Resolve a repo-relative path strictly inside the locked repo root, or null if invalid. */
export function resolveLockedPath(
  relPath: string,
  root = lockedRepo().path,
): { clean: string; abs: string } | null {
  const clean = String(relPath || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
  if (
    !clean ||
    clean.startsWith("/") ||
    /^[A-Za-z]:/.test(clean) ||
    clean.split("/").includes("..") ||
    clean === ".git" ||
    clean.startsWith(".git/")
  ) {
    return null;
  }
  const absRoot = resolve(root);
  const abs = resolve(absRoot, clean);
  const rel = relative(absRoot, abs);
  if (!rel || rel.startsWith("..") || resolve(absRoot, rel) !== abs) return null;
  return { clean, abs };
}

/**
 * The tool result for a path that `resolveLockedPath` refused, saying which rule it broke. A model whose call lost its
 * path believes it sent one, so "must stay inside the repo" sends it chasing the wrong fix; "no file path was given"
 * does not.
 */
export function rejectedPathMessage(relPath: string): string {
  const clean = String(relPath || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
  if (!clean) {
    return 'Rejected: no file path was given. Send "path" as its own field: a path relative to the repo root, such as src/main.kt.';
  }
  if (clean.startsWith("/") || /^[A-Za-z]:/.test(clean)) {
    return `Rejected: file path "${clean}" is absolute. Use a path relative to the repo root.`;
  }
  if (clean.split("/").includes("..")) {
    return `Rejected: file path "${clean}" leaves the repo. Use a path inside the repo root.`;
  }
  if (clean === ".git" || clean.startsWith(".git/")) {
    return `Rejected: file path "${clean}" is inside .git, which the file tools do not touch.`;
  }
  return `Rejected: file path "${clean}" must stay inside the locked repo.`;
}

function findClosestSnippet(src: string, target: string): string {
  const probe = target
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length >= 6);
  if (!probe) return "";
  const lines = src.split(/\r?\n/);
  let hit = lines.findIndex((l) => l.includes(probe));
  if (hit === -1) {
    const low = probe.toLowerCase();
    hit = lines.findIndex((l) => l.toLowerCase().includes(low));
  }
  if (hit === -1) {
    const token = probe
      .split(/[^A-Za-z0-9_$]+/)
      .filter((w) => w.length >= 6)
      .sort((a, b) => b.length - a.length)[0];
    if (token) hit = lines.findIndex((l) => l.includes(token));
  }
  if (hit === -1) return "";
  const from = Math.max(0, hit - 8);
  const to = Math.min(lines.length, hit + 11);
  return lines
    .slice(from, to)
    .map((l, idx) => `${from + idx + 1}|${l}`)
    .join("\n");
}

export type { EditPair };

/** The failure text for a refused edit. A missing target names the edit and shows the closest lines. */
function editFailure(
  outcome: { message: string; index?: number },
  clean: string,
  src: string,
  edits: EditPair[],
): string {
  if (!outcome.message.includes("was not found")) return outcome.message;
  const n = outcome.index ?? 1;
  const hint = findClosestSnippet(src, String(edits[n - 1]?.target ?? ""));
  const ctx = hint ? `\nClosest match in ${clean}:\n${hint}` : "";
  return `Edit failed: target text not found in ${clean} for edit(s) #${n}. Re-read the exact lines with read_file and retry.${ctx}`;
}

/** Names an edit drops from the file entirely, so a lost call or field is seen after the edit, not assumed. */
function droppedNote(edits: EditPair[], next: string, clean: string): string {
  const gone = silentRemovals(
    edits.map((e) => e.target).join("\n"),
    edits.map((e) => e.replacement).join("\n"),
  )
    .filter((name) => name.length >= 4 && !next.includes(name))
    .slice(0, 8);
  return gone.length
    ? `\nNote: this edit removed ${gone.join(", ")} from ${clean}. If that was not intended, restore it.`
    : "";
}

/** Atomic multi-hunk search-and-replace edit inside the locked repo. */
export async function editLockedFileEdits(
  relPath: string,
  edits: EditPair[],
  root = lockedRepo().path,
): Promise<string> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return rejectedPathMessage(relPath);
  if (!Array.isArray(edits) || edits.length === 0) {
    return "Rejected: edits cannot be empty.";
  }
  try {
    const src = await retryTransient(() => readFile(loc.abs, "utf8"));
    const emptyAt = edits.findIndex((e) => !e.target);
    if (emptyAt >= 0) return `Rejected: edit #${emptyAt + 1} target text cannot be empty.`;
    // Each target must match exactly once; the matcher refuses a target that matches several places.
    const outcome = applyEditPairs(src, edits);
    if (!outcome.ok) return editFailure(outcome, loc.clean, src, edits);
    await retryTransient(() => writeFile(loc.abs, outcome.text, "utf8"));
    const [diag, blastCard] = await Promise.all([
      runPostEditDiagnostics(loc.clean, loc.abs, root),
      computeExportBlastRadiusCard({
        relPath: loc.clean,
        beforeContent: src,
        afterContent: outcome.text,
        repoRoot: root,
      }).catch(() => ""),
    ]);
    const n = outcome.replacements;
    return `Edited ${loc.clean} (${n} replacement${n === 1 ? "" : "s"}).${diag}${blastCard}${droppedNote(edits, outcome.text, loc.clean)}`;
  } catch (err) {
    return `Edit failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
  }
}

/** Exact search-and-replace edit inside the locked repo (far more reliable than unified diffs). */
export async function editLockedFile(
  relPath: string,
  target: string,
  replacement: string,
  root = lockedRepo().path,
): Promise<string> {
  return editLockedFileEdits(relPath, [{ target, replacement }], root);
}

/** Delete a file strictly inside the locked repo. */
export async function deleteLockedFile(relPath: string, root = lockedRepo().path): Promise<string> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return rejectedPathMessage(relPath);
  try {
    await retryTransient(() => unlink(loc.abs));
    return `Deleted ${loc.clean}`;
  } catch (err) {
    return `Delete failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
  }
}

/** List files under a directory inside the locked repo (skips node_modules/.git/dist/target). */
export async function listLockedFiles(
  relDir = ".",
  pattern?: string,
  root = lockedRepo().path,
): Promise<string> {
  const cleanDir = String(relDir || ".")
    .trim()
    .replace(/\\/g, "/");
  let startAbs = resolve(root);
  if (cleanDir && cleanDir !== ".") {
    const loc = resolveLockedPath(cleanDir, root);
    if (!loc) return "Rejected: directory path must stay inside the locked repo.";
    startAbs = loc.abs;
  }
  const needle = (pattern || "").trim().toLowerCase();
  const hits: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (hits.length >= 200 || depth > 5) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (hits.length >= 200) break;
      if (e.isDirectory() && SKIP_DIRS.has(e.name)) continue;
      const full = join(dir, e.name);
      const rel = relative(resolve(root), full).replace(/\\/g, "/");
      if (!needle || rel.toLowerCase().includes(needle)) {
        hits.push(e.isDirectory() ? `${rel}/` : rel);
      }
      if (e.isDirectory()) await walk(full, depth + 1);
    }
  };
  await walk(startAbs, 0);
  if (!hits.length) return "(no matching files)";
  const suffix =
    hits.length >= 200 ? "\n…(truncated at 200 entries; pass a narrower path/pattern)" : "";
  return hits.join("\n") + suffix;
}

/** Fast extended-regex (with literal fallback) search across the locked repo using git grep. */
export async function grepLockedFiles(
  query: string,
  relPath?: string,
  root = lockedRepo().path,
): Promise<string> {
  const q = String(query || "").trim();
  if (!q) return "Rejected: search query cannot be empty.";
  const buildArgs = (modeFlag: "-E" | "--fixed-strings") => {
    const a = ["grep", "-n", "-I", "--untracked", modeFlag, "--max-count=20", q];
    if (relPath && relPath.trim() && relPath.trim() !== ".") {
      const loc = resolveLockedPath(relPath, root);
      if (!loc) return null;
      a.push("--", loc.clean);
    }
    return a;
  };
  const regexArgs = buildArgs("-E");
  if (!regexArgs) return "Rejected: search path must stay inside the locked repo.";
  const runGrep = async (args: string[]) => {
    const { stdout } = await execFileAsync("git", args, {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 15_000,
      maxBuffer: 1_000_000,
    });
    const lines = stdout.trim().split(/\r?\n/).slice(0, 120);
    return lines.join("\n") || "(no matches)";
  };
  try {
    return await runGrep(regexArgs);
  } catch (err) {
    const e = err as { code?: number };
    if (e.code === 1) return "(no matches)";
    // Invalid regex syntax (exit >= 2): retry as literal fixed-strings
    try {
      const fixedArgs = buildArgs("--fixed-strings");
      return fixedArgs ? await runGrep(fixedArgs) : "(no matches)";
    } catch (err2) {
      const e2 = err2 as { code?: number };
      if (e2.code === 1) return "(no matches)";
      return `Search failed: ${err2 instanceof Error ? err2.message : String(err2)}`.slice(0, 500);
    }
  }
}
