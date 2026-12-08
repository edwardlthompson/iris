import { execFile } from "node:child_process";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);
const CODE_EXT_RE = /\.(?:ts|tsx|mts|js|mjs|cjs|py|rs|go|css|html|json|md)$/i;
const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "where",
  "how",
  "what",
]);

type RepoIndex = { docs: Map<string, string>; dirty: boolean; watching: boolean };
const indexCache = new Map<string, RepoIndex>();

async function getRepoDocs(absRoot: string): Promise<Map<string, string> | null> {
  let entry = indexCache.get(absRoot);
  if (entry && !entry.dirty) return entry.docs;

  let files: string[] = [];
  try {
    const { stdout } = await execFileAsync("git", ["ls-files"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 5_000,
      maxBuffer: 1_000_000,
    });
    files = stdout
      .trim()
      .split(/\r?\n/)
      .filter((f) => CODE_EXT_RE.test(f) && !f.includes("lock"));
  } catch {
    return null;
  }

  const docs = new Map<string, string>();
  for (const rel of files.slice(0, 350)) {
    try {
      const text = await readFile(join(absRoot, rel), "utf8");
      if (text.length <= 120_000) docs.set(rel, text);
    } catch {
      /* skip unreadable */
    }
  }
  if (!entry) {
    entry = { docs, dirty: false, watching: false };
    indexCache.set(absRoot, entry);
    try {
      watch(absRoot, { recursive: true }, () => {
        const cur = indexCache.get(absRoot);
        if (cur) cur.dirty = true;
      }).unref();
      entry.watching = true;
    } catch {
      /* watch unsupported on some platforms */
    }
  } else {
    entry.docs = docs;
    entry.dirty = false;
  }
  return docs;
}

/** Cached BM25-style local code search over tracked files with fs.watch invalidation. */
export async function semanticCodeSearch(
  query: string,
  root = lockedRepo().path,
  limit = 12,
): Promise<string> {
  const terms = String(query || "")
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  if (!terms.length) return "Rejected: query needs at least one descriptive term.";

  const docs = await getRepoDocs(resolve(root));
  if (!docs) return "Semantic search unavailable (not a git repo).";

  const scored: Array<{ file: string; score: number; preview: string }> = [];
  for (const [rel, text] of docs) {
    const lowPath = rel.toLowerCase();
    let score = 0;
    for (const t of terms) if (lowPath.includes(t)) score += 6;
    const low = text.toLowerCase();
    let bestLine = "";
    for (const t of terms) {
      const idx = low.indexOf(t);
      if (idx !== -1) {
        score += 2 + Math.min(5, low.split(t).length - 1);
        if (!bestLine) {
          const lineStart = text.lastIndexOf("\n", idx) + 1;
          const lineEnd = text.indexOf("\n", idx);
          bestLine = text.slice(lineStart, lineEnd === -1 ? lineStart + 120 : lineEnd).trim();
        }
      }
    }
    if (score > 0) scored.push({ file: rel, score, preview: bestLine.slice(0, 110) });
  }
  scored.sort((a, b) => b.score - a.score);
  if (!scored.length) return "(no semantic matches found)";
  return scored
    .slice(0, limit)
    .map((s) => `${s.file} (score ${s.score})${s.preview ? ` — ${s.preview}` : ""}`)
    .join("\n");
}
