/**
 * Step-1 Pre-Flight X-Ray Pack (#105).
 * Deterministically pre-resolves mentioned file paths, `file:line` stack traces,
 * `#row` IDs from `BUILD_PLAN.md`, and exported symbol signatures within a hard
 * <= 1,500-token (~6,000-char) budget before Step 1 calls the model.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const PREFLIGHT_MAX_TOKENS = 1_500;
const CHARS_PER_TOKEN = 4;

const FILE_LINE_RE =
  /\b([\w./\\-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|json|md|css|html))(?::(\d{1,5}))?\b/g;
const ROW_ID_RE = /(?:^|\s)#(\d{1,4})\b/g;
const SYMBOL_TOKEN_RE = /\b(?:[a-z]+[A-Z][A-Za-z0-9_]{2,}|[A-Z][a-zA-Z0-9]{3,})\b/g;
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  "coverage",
  "target",
  ".next",
]);

function walkShallowFiles(root: string, maxFiles = 250): string[] {
  const found: string[] = [];
  const queue = [root];
  while (queue.length > 0 && found.length < maxFiles) {
    const dir = queue.shift()!;
    let entries: string[] = [];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of entries) {
      if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
      const full = join(dir, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) queue.push(full);
      else if (st.isFile() && st.size <= 250_000) found.push(full);
      if (found.length >= maxFiles) break;
    }
  }
  return found;
}

function sliceWithLines(content: string, startLine1: number, endLine1: number): string {
  const lines = content.split(/\r?\n/);
  const lo = Math.max(1, startLine1);
  const hi = Math.min(lines.length, endLine1);
  const out: string[] = [];
  for (let i = lo; i <= hi; i += 1) out.push(`${i}| ${lines[i - 1] ?? ""}`);
  return out.join("\n");
}

export function buildPreFlightXrayPack(
  prompt: string,
  repoRoot: string,
  maxTokens = PREFLIGHT_MAX_TOKENS,
): string {
  const text = String(prompt || "").trim();
  if (!text) return "";
  const absRoot = resolve(repoRoot);
  const maxChars = maxTokens * CHARS_PER_TOKEN;
  const sections: string[] = [];
  let usedChars = 0;

  const pushSection = (block: string): boolean => {
    if (!block) return true;
    if (usedChars + block.length + 2 > maxChars) {
      const room = maxChars - usedChars - 32;
      if (room > 120) {
        sections.push(`${block.slice(0, room)}\n...[xray budget cap]`);
        usedChars = maxChars;
      }
      return false;
    }
    sections.push(block);
    usedChars += block.length + 2;
    return true;
  };

  // 1. Resolve `#row` references from BUILD_PLAN.md
  const rowIds = [...new Set([...text.matchAll(ROW_ID_RE)].map((m) => m[1]!))].slice(0, 4);
  const bpPath = join(absRoot, "BUILD_PLAN.md");
  if (rowIds.length > 0 && existsSync(bpPath)) {
    try {
      const bpLines = readFileSync(bpPath, "utf8").split(/\r?\n/);
      for (const id of rowIds) {
        const hit = bpLines.find((l) => l.includes(`**#${id}**`) || l.includes(`#${id} `));
        if (hit) pushSection(`[BUILD_PLAN #${id}] ${hit.trim()}`);
      }
    } catch {
      /* ignore */
    }
  }

  // 2. Resolve mentioned paths and `file:line` stack traces
  const allFiles = walkShallowFiles(absRoot);
  const seenFiles = new Set<string>();
  for (const m of text.matchAll(FILE_LINE_RE)) {
    const rawRef = (m[1] || "").replace(/\\/g, "/");
    const lineNum = m[2] ? Number.parseInt(m[2], 10) : null;
    let absHit = join(absRoot, rawRef);
    if (!existsSync(absHit)) {
      const base = rawRef.split("/").pop()?.toLowerCase() ?? "";
      const match = allFiles.find(
        (f) =>
          f.replace(/\\/g, "/").toLowerCase().endsWith(`/${base}`) ||
          f.toLowerCase().endsWith(base),
      );
      if (!match) continue;
      absHit = match;
    }
    const rel = relative(absRoot, absHit).replace(/\\/g, "/");
    const key = `${rel}:${lineNum ?? 0}`;
    if (seenFiles.has(key)) continue;
    seenFiles.add(key);
    try {
      const body = readFileSync(absHit, "utf8");
      const snippet = lineNum
        ? sliceWithLines(body, lineNum - 10, lineNum + 12)
        : sliceWithLines(body, 1, 28);
      if (!pushSection(`[File ${rel}${lineNum ? `:${lineNum}` : ""}]\n${snippet}`)) break;
    } catch {
      /* ignore */
    }
    if (seenFiles.size >= 4) break;
  }

  // 3. Resolve exported symbol definitions if budget remains
  const symbols = [...new Set([...text.matchAll(SYMBOL_TOKEN_RE)].map((m) => m[0]))].slice(0, 4);
  if (symbols.length > 0 && usedChars < maxChars - 300) {
    for (const sym of symbols) {
      const declRe = new RegExp(
        `\\bexport\\s+(?:async\\s+)?(?:function|class|const|type|interface)\\s+${sym}\\b`,
      );
      for (const f of allFiles) {
        if (!/\.(?:ts|tsx|js|mjs)$/i.test(f)) continue;
        let content = "";
        try {
          content = readFileSync(f, "utf8");
        } catch {
          continue;
        }
        const idx = content.split(/\r?\n/).findIndex((l) => declRe.test(l));
        if (idx >= 0) {
          const rel = relative(absRoot, f).replace(/\\/g, "/");
          pushSection(
            `[Symbol ${sym} in ${rel}:${idx + 1}]\n${sliceWithLines(content, idx + 1, idx + 8)}`,
          );
          break;
        }
      }
    }
  }

  if (sections.length === 0) return "";
  return `<preflight_xray>\n${sections.join("\n\n")}\n</preflight_xray>`;
}
