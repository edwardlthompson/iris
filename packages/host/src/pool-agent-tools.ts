import { execFile } from "node:child_process";
import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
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

/** Exact search-and-replace edit inside the locked repo (far more reliable than unified diffs). */
export async function editLockedFile(
  relPath: string,
  target: string,
  replacement: string,
  root = lockedRepo().path,
): Promise<string> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return "Rejected: file path must stay inside the locked repo.";
  if (!target) return "Rejected: target text cannot be empty.";
  try {
    const src = await readFile(loc.abs, "utf8");
    const first = src.indexOf(target);
    if (first === -1) {
      return `Edit failed: target text not found in ${loc.clean}. Re-read the exact lines with read_file and retry.`;
    }
    const count = src.split(target).length - 1;
    const updated = src.replaceAll(target, replacement);
    await writeFile(loc.abs, updated, "utf8");
    return `Edited ${loc.clean} (${count} replacement${count === 1 ? "" : "s"}).`;
  } catch (err) {
    return `Edit failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
  }
}

/** Delete a file strictly inside the locked repo. */
export async function deleteLockedFile(relPath: string, root = lockedRepo().path): Promise<string> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return "Rejected: file path must stay inside the locked repo.";
  try {
    await unlink(loc.abs);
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

/** Fast text search across the locked repo using git grep. */
export async function grepLockedFiles(
  query: string,
  relPath?: string,
  root = lockedRepo().path,
): Promise<string> {
  const q = String(query || "").trim();
  if (!q) return "Rejected: search query cannot be empty.";
  const args = ["grep", "-n", "-I", "--untracked", "--fixed-strings", "--max-count=10", q];
  if (relPath && relPath.trim() && relPath.trim() !== ".") {
    const loc = resolveLockedPath(relPath, root);
    if (!loc) return "Rejected: search path must stay inside the locked repo.";
    args.push("--", loc.clean);
  }
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 15_000,
      maxBuffer: 1_000_000,
    });
    const lines = stdout.trim().split(/\r?\n/).slice(0, 80);
    return lines.join("\n") || "(no matches)";
  } catch (err) {
    const e = err as { code?: number; stdout?: string };
    if (e.code === 1) return "(no matches)";
    return `Search failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
  }
}
