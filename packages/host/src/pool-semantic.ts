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

// BM25 constants: term-frequency saturation (K1) and document-length normalisation (B).
const K1 = 1.2;
const B = 0.75;
// A query word in the file path adds one idf unit: a path signal kept apart from the body text.
const PATH_BOOST = 1;

type DocStats = { tf: Map<string, number>; length: number; pathWords: Set<string> };
type RepoIndex = {
  docs: Map<string, string>;
  stats: Map<string, DocStats>;
  avgLength: number;
  dirty: boolean;
  watching: boolean;
};
const indexCache = new Map<string, RepoIndex>();

/** Lowercase words of a text. camelCase and snake_case parts are split out: fetchUserProfile gives fetch, user, profile. */
function wordsOf(text: string): string[] {
  const words: string[] = [];
  for (const run of text.split(/[^A-Za-z0-9]+/)) {
    if (!run) continue;
    const parts = run
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
      .split(" ");
    for (const part of parts) {
      const word = part.toLowerCase();
      if (word.length >= 2) words.push(word);
    }
  }
  return words;
}

function statsOf(rel: string, text: string): DocStats {
  const words = wordsOf(text);
  const tf = new Map<string, number>();
  for (const word of words) tf.set(word, (tf.get(word) ?? 0) + 1);
  return { tf, length: words.length, pathWords: new Set(wordsOf(rel)) };
}

async function getRepoIndex(absRoot: string): Promise<RepoIndex | null> {
  let entry = indexCache.get(absRoot);
  if (entry && !entry.dirty) return entry;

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
  const stats = new Map<string, DocStats>();
  let total = 0;
  for (const [rel, text] of docs) {
    const s = statsOf(rel, text);
    stats.set(rel, s);
    total += s.length;
  }
  const avgLength = docs.size ? Math.max(1, total / docs.size) : 1;

  if (!entry) {
    entry = { docs, stats, avgLength, dirty: false, watching: false };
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
    Object.assign(entry, { docs, stats, avgLength, dirty: false });
  }
  return entry;
}

/** The first line that names a query word, trimmed for the result list. */
function previewLine(text: string, terms: Set<string>): string {
  for (const line of text.split(/\r?\n/)) {
    if (wordsOf(line).some((w) => terms.has(w))) return line.trim().slice(0, 110);
  }
  return "";
}

/**
 * Local code search over tracked files with fs.watch invalidation. A hybrid lexical ranking, not embeddings:
 * BM25 over camelCase-aware words (idf weights rare words; length normalisation stops long files winning on repeats),
 * plus a path signal when a query word is in the file name.
 */
export async function semanticCodeSearch(
  query: string,
  root = lockedRepo().path,
  limit = 12,
): Promise<string> {
  const terms = [
    ...new Set(wordsOf(String(query || "")).filter((w) => w.length >= 3 && !STOP_WORDS.has(w))),
  ];
  if (!terms.length) return "Rejected: query needs at least one descriptive term.";

  const index = await getRepoIndex(resolve(root));
  if (!index) return "Semantic search unavailable (not a git repo).";

  const n = index.stats.size;
  const idf = new Map<string, number>();
  for (const t of terms) {
    let df = 0;
    for (const s of index.stats.values()) if (s.tf.has(t)) df++;
    idf.set(t, Math.log(1 + (n - df + 0.5) / (df + 0.5)));
  }

  const scored: Array<{ file: string; score: number }> = [];
  for (const [rel, s] of index.stats) {
    let score = 0;
    for (const t of terms) {
      const w = idf.get(t) ?? 0;
      const tf = s.tf.get(t) ?? 0;
      if (tf) {
        score += w * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + B * (s.length / index.avgLength))));
      }
      if (s.pathWords.has(t)) score += w * PATH_BOOST;
    }
    if (score > 0) scored.push({ file: rel, score });
  }
  scored.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  if (!scored.length) return "(no semantic matches found)";

  const termSet = new Set(terms);
  return scored
    .slice(0, limit)
    .map(({ file, score }) => {
      const preview = previewLine(index.docs.get(file) ?? "", termSet);
      return `${file} (score ${score.toFixed(2)})${preview ? ` — ${preview}` : ""}`;
    })
    .join("\n");
}
