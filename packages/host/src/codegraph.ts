/**
 * Clean-room persistent local code knowledge graph, answer-freshness hash validator,
 * and cross-call explore dedup session cache.
 * Adapted from colbymchenry/codegraph (MIT, 18f594fa14876a095fc5481fb95836c2a7f89ac9).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export type CodeNode = {
  id: string;
  file: string;
  name: string;
  kind: string;
  hash: string;
};

export type CodeEdge = {
  from: string;
  to: string;
  kind: "imports" | "calls" | "extends";
};

export type CodeGraphIndex = {
  version: 1;
  files: Record<string, { hash: string; nodes: CodeNode[]; edges: CodeEdge[] }>;
};

const DECL_RE =
  /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?(function|class|const|type|interface|enum|def|fn|struct)\s+([A-Za-z0-9_]+)/;
const EXTENDS_RE = /\bclass\s+([A-Za-z0-9_]+)\s+extends\s+([A-Za-z0-9_]+)/g;
const IMPORT_RE = /(?:from\s+["']([^"']+)["']|require\s*\(\s*["']([^"']+)["']\s*\))/g;
const CALL_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
const KEYWORDS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "function",
  "new",
  "typeof",
]);

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function createEmptyCodeGraph(): CodeGraphIndex {
  return { version: 1, files: {} };
}

function parseFile(
  file: string,
  content: string,
  hash: string,
): { nodes: CodeNode[]; edges: CodeEdge[] } {
  const nodes: CodeNode[] = [];
  const edges: CodeEdge[] = [];
  const seenEdges = new Set<string>();
  const addEdge = (from: string, to: string, kind: CodeEdge["kind"]) => {
    const key = `${kind}:${from}->${to}`;
    if (!seenEdges.has(key) && from !== to) {
      seenEdges.add(key);
      edges.push({ from, to, kind });
    }
  };

  let currentOwner = file;
  for (const line of content.split(/\r?\n/)) {
    const decl = DECL_RE.exec(line);
    if (decl?.[1] && decl[2]) {
      const id = `${file}#${decl[2]}`;
      nodes.push({ id, file, name: decl[2], kind: decl[1], hash });
      if (decl[1] === "function" || decl[1] === "class" || decl[1] === "def" || decl[1] === "fn") {
        currentOwner = decl[2];
      }
    }
    for (const c of line.matchAll(CALL_RE)) {
      const callee = c[1];
      if (callee && !KEYWORDS.has(callee) && callee !== decl?.[2]) {
        addEdge(currentOwner, callee, "calls");
      }
    }
  }
  for (const m of content.matchAll(IMPORT_RE)) {
    const target = m[1] || m[2];
    if (target) addEdge(file, target, "imports");
  }
  for (const m of content.matchAll(EXTENDS_RE)) {
    if (m[1] && m[2]) addEdge(m[1], m[2], "extends");
  }
  return { nodes, edges };
}

/** Incrementally sync `files` into `index`; byte-identical files keep cached nodes & edges. */
export function syncCodeGraph(
  index: CodeGraphIndex,
  files: ReadonlyMap<string, string>,
): { index: CodeGraphIndex; reparsed: number; deleted: number } {
  const next: Record<string, { hash: string; nodes: CodeNode[]; edges: CodeEdge[] }> = {};
  let reparsed = 0;
  let deleted = 0;
  for (const file of Object.keys(index.files)) {
    if (!files.has(file)) deleted += 1;
  }
  for (const [file, content] of files.entries()) {
    const hash = sha256(content);
    const prev = index.files[file];
    if (prev && prev.hash === hash) {
      next[file] = prev;
      continue;
    }
    next[file] = { hash, ...parseFile(file, content, hash) };
    reparsed += 1;
  }
  return { index: { version: 1, files: next }, reparsed, deleted };
}

export function loadCodeGraph(path: string): CodeGraphIndex {
  if (!existsSync(path)) return createEmptyCodeGraph();
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as CodeGraphIndex;
    return parsed?.version === 1 && parsed.files ? parsed : createEmptyCodeGraph();
  } catch {
    return createEmptyCodeGraph();
  }
}

export function saveCodeGraph(path: string, index: CodeGraphIndex): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(index), "utf8");
}

function allEdges(index: CodeGraphIndex): CodeEdge[] {
  return Object.values(index.files).flatMap((f) => f.edges);
}

export function queryCallers(index: CodeGraphIndex, symbol: string): string[] {
  return [
    ...new Set(
      allEdges(index)
        .filter((e) => e.kind === "calls" && e.to === symbol)
        .map((e) => e.from),
    ),
  ];
}

export function queryCallees(index: CodeGraphIndex, symbol: string): string[] {
  return [
    ...new Set(
      allEdges(index)
        .filter((e) => e.kind === "calls" && e.from === symbol)
        .map((e) => e.to),
    ),
  ];
}

/** BFS over reverse edges to find upstream dependents affected by changing `target`. */
export function impactRadius(index: CodeGraphIndex, target: string, maxDepth = 2): string[] {
  const edges = allEdges(index);
  const visited = new Set<string>([target]);
  let frontier = [target];
  for (let d = 0; d < maxDepth && frontier.length > 0; d += 1) {
    const next: string[] = [];
    for (const node of frontier) {
      for (const e of edges) {
        if (e.to === node && !visited.has(e.from)) {
          visited.add(e.from);
          next.push(e.from);
        }
      }
    }
    frontier = next;
  }
  visited.delete(target);
  return [...visited].sort();
}

/** Bounded SHA-256 freshness check against disk files (flags stale/missing answers). */
export function validateAnswerFreshness(
  root: string,
  files: readonly { path: string; contentHash: string }[],
  maxFiles = 200,
): { stale: string[]; unchecked: string[] } {
  const absRoot = resolve(root);
  const stale: string[] = [];
  const unchecked: string[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const item = files[i]!;
    if (i >= maxFiles) {
      unchecked.push(item.path);
      continue;
    }
    try {
      const target = resolve(absRoot, item.path);
      const rel = relative(absRoot, target);
      if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
        stale.push(item.path);
        continue;
      }
      const actual = sha256(readFileSync(target, "utf8"));
      if (actual !== item.contentHash) stale.push(item.path);
    } catch {
      stale.push(item.path);
    }
  }
  return { stale, unchecked };
}

/** Prove-it cross-call dedup: emits a back-reference only when bytes are identical and >= 8 lines. */
export class ExploreDedupSession {
  private readonly seen = new Map<string, { hash: string; lines: number; symbols: string[] }>();

  checkOrRecord(
    file: string,
    content: string,
    symbols: string[] = [],
  ): { cached: boolean; pointer?: string } {
    const hash = sha256(content);
    const lines = content.split(/\r?\n/).length;
    const prev = this.seen.get(file);
    if (prev && prev.hash === hash && lines >= 8) {
      const symNote = prev.symbols.slice(0, 5).join(", ");
      return {
        cached: true,
        pointer: `[Already delivered unchanged in this session: ${file} (${lines} lines${symNote ? `; symbols: ${symNote}` : ""})]`,
      };
    }
    this.seen.set(file, { hash, lines, symbols });
    return { cached: false };
  }
}

export function codegraphMcpRecipe(): string {
  return join("docs", "MCP_RECIPES.md");
}
