import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Clean-room import-graph ranked repo map (INSP-02, inspired by Aider-AI/aider).
 * Scores source files by inbound import references and packs top exported declarations
 * within an explicit character/token budget (no native Tree-sitter WASM requirement).
 */

export type RankedRepoFile = {
  file: string;
  score: number;
  symbols: string[];
};

const SOURCE_EXT_RE = /\.(ts|tsx|mts|js|mjs|py|rs|go|kt|java)$/i;
const IMPORT_RE =
  /(?:import\s+[\s\S]*?from\s+["']([^"']+)["']|require\s*\(\s*["']([^"']+)["']\s*\)|from\s+([a-zA-Z0-9_.]+)\s+import)/g;
const SYMBOL_RE =
  /^\s*(?:export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|type|interface|enum)\s+([A-Za-z0-9_]+)|(?:async\s+)?def\s+([A-Za-z0-9_]+)|class\s+([A-Za-z0-9_]+)|pub(?:\([^)]*\))?\s+(?:async\s+)?(?:fn|struct|enum|trait|type)\s+([A-Za-z0-9_]+))/;

export function rankRepoFilesFromMap(files: ReadonlyMap<string, string>): RankedRepoFile[] {
  const byStem = new Map<string, string[]>();
  const refCounts = new Map<string, number>();
  const symbolsByFile = new Map<string, string[]>();

  for (const path of files.keys()) {
    refCounts.set(path, 0);
    const stem = basename(path)
      .replace(/\.(?:js|ts|tsx|mjs|mts|py|rs|go|kt|java)$/i, "")
      .toLowerCase();
    const bucket = byStem.get(stem) ?? [];
    bucket.push(path);
    byStem.set(stem, bucket);
  }

  for (const [file, content] of files.entries()) {
    const syms: string[] = [];
    for (const line of content.split(/\r?\n/)) {
      const m = SYMBOL_RE.exec(line);
      const sym = m?.[1] || m?.[2] || m?.[3] || m?.[4];
      if (sym && syms.length < 16) syms.push(sym);
    }
    symbolsByFile.set(file, syms);
    IMPORT_RE.lastIndex = 0;
    for (const m of content.matchAll(IMPORT_RE)) {
      const spec = (m[1] || m[2] || m[3] || "").replace(/\.(?:js|ts|mjs)$/i, "");
      const targetStem = spec.split(/[/.]/).filter(Boolean).pop()?.toLowerCase();
      if (!targetStem) continue;
      for (const hit of byStem.get(targetStem) ?? []) {
        if (hit !== file) refCounts.set(hit, (refCounts.get(hit) ?? 0) + 1);
      }
    }
  }

  return [...files.keys()]
    .map((file) => {
      const symbols = symbolsByFile.get(file) ?? [];
      const inbound = refCounts.get(file) ?? 0;
      const score = inbound * 3 + Math.min(symbols.length, 8);
      return { file, score, symbols };
    })
    .sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
}

export function formatRankedRepoMap(
  ranked: readonly RankedRepoFile[],
  budgetChars = 4_000,
): string {
  const lines: string[] = [];
  let used = 0;
  for (const item of ranked) {
    if (!item.symbols.length && item.score === 0) continue;
    const line = `${item.file} (${item.score}): ${item.symbols.join(", ") || "module"}`;
    if (used + line.length + 1 > budgetChars && lines.length > 0) break;
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join("\n");
}

export async function buildRankedRepoMap(
  root: string,
  budgetChars = 4_000,
  maxFiles = 200,
): Promise<string> {
  const absRoot = resolve(root);
  try {
    const { stdout } = await execFileAsync("git", ["ls-files"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 10_000,
      maxBuffer: 2_000_000,
    });
    const candidates = stdout
      .split(/\r?\n/)
      .filter((f) => SOURCE_EXT_RE.test(f) && !/\.test\.|\.spec\.|\/dist\//i.test(f))
      .slice(0, maxFiles);
    const contents = new Map<string, string>();
    for (const rel of candidates) {
      try {
        contents.set(rel, readFileSync(join(absRoot, rel), "utf8").slice(0, 16_000));
      } catch {
        /* skip unreadable file */
      }
    }
    return formatRankedRepoMap(rankRepoFilesFromMap(contents), budgetChars);
  } catch {
    return "";
  }
}
