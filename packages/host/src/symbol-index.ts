import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type SymbolHit = { file: string; line: number; text: string };

const DECL_RE =
  /^(?:export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|type|interface|enum)\s+|(?:async\s+)?def\s+|class\s+|pub(?:\([^)]*\))?\s+(?:async\s+)?(?:fn|struct|enum|trait|type)\s+|(?:public|private|protected)\s+(?:static\s+)?(?:class|interface|enum|\w+\s+\w+\s*\())/i;

const indexCache = new Map<string, { at: number; hits: SymbolHit[] }>();
const INDEX_TTL_MS = 60_000;

async function buildSymbolIndex(root: string): Promise<SymbolHit[]> {
  const absRoot = resolve(root);
  const cached = indexCache.get(absRoot);
  if (cached && Date.now() - cached.at < INDEX_TTL_MS) return cached.hits;
  const pattern =
    "^(export (default )?(async )?(function|class|const|type|interface|enum) |(async )?def |class |pub (async )?(fn|struct|enum|trait) )";
  try {
    const { stdout } = await execFileAsync(
      "git",
      [
        "grep",
        "-n",
        "-E",
        "-I",
        "--untracked",
        pattern,
        "--",
        "*.ts",
        "*.tsx",
        "*.js",
        "*.mjs",
        "*.py",
        "*.rs",
        "*.java",
      ],
      { cwd: absRoot, windowsHide: true, timeout: 15_000, maxBuffer: 4_000_000 },
    );
    const hits: SymbolHit[] = [];
    for (const raw of stdout.split(/\r?\n/)) {
      const m = /^([^:]+):(\d+):(.*)$/.exec(raw);
      if (!m) continue;
      const text = m[3]!.trim();
      if (!DECL_RE.test(text)) continue;
      hits.push({ file: m[1]!, line: Number(m[2]!), text: text.slice(0, 140) });
    }
    indexCache.set(absRoot, { at: Date.now(), hits });
    return hits;
  } catch {
    return [];
  }
}

/** Search the repo symbol map for exported functions, classes, types, or methods by name. */
export async function findSymbolInRepo(query: string, root = lockedRepo().path): Promise<string> {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return "Rejected: symbol query cannot be empty.";
  const all = await buildSymbolIndex(root);
  const exact = all.filter((h) => h.text.toLowerCase().includes(q));
  if (!exact.length) return `(no symbol declarations matching "${query}")`;
  return exact
    .slice(0, 40)
    .map((h) => `${h.file}:${h.line}  ${h.text}`)
    .join("\n");
}

const STOPWORDS = new Set([
  "this",
  "that",
  "with",
  "from",
  "into",
  "when",
  "where",
  "what",
  "which",
  "have",
  "been",
  "they",
  "them",
  "their",
  "there",
  "these",
  "those",
  "just",
  "only",
  "make",
  "sure",
  "please",
  "could",
  "would",
  "should",
  "about",
  "after",
  "before",
  "instead",
  "because",
  "running",
]);

/** Pre-fetch matching repo symbols/files for a prompt so Step 1 starts with concrete pointers. */
export async function prefetchRelevantContext(
  prompt: string,
  root = lockedRepo().path,
): Promise<string> {
  const tokens = Array.from(
    new Set(
      (prompt.match(/[A-Za-z0-9_.-]{4,}/g) ?? [])
        .map((t) => t.toLowerCase())
        .filter((t) => !STOPWORDS.has(t)),
    ),
  ).slice(0, 6);
  if (!tokens.length) return "";
  const all = await buildSymbolIndex(root);
  if (!all.length) return "";
  const scored: Array<{ hit: SymbolHit; score: number }> = [];
  for (const hit of all) {
    const hay = `${hit.file} ${hit.text}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) if (hay.includes(tok)) score += 1;
    if (score > 0) scored.push({ hit, score });
  }
  if (!scored.length) return "";
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 15).map((s) => `${s.hit.file}:${s.hit.line}  ${s.hit.text}`);
  return `Prefetched repo pointers:\n${top.join("\n")}`;
}
