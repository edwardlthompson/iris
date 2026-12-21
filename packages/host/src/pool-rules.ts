import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export interface ScopedRule {
  name: string;
  description?: string;
  alwaysApply: boolean;
  globs: string[];
  body: string;
}

function globToRegExp(glob: string): RegExp {
  const esc = glob
    .trim()
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\?/g, ".")
    .replace(/\*\*\//g, "::DOUBLESTARSLASH::")
    .replace(/\*\*/g, "::DOUBLESTAR::")
    .replace(/\*/g, "[^/]*")
    .replace(/::DOUBLESTARSLASH::/g, "(?:.*/)?")
    .replace(/::DOUBLESTAR::/g, ".*");
  return new RegExp(`^${esc}$`, "i");
}

function parseMdc(name: string, raw: string): ScopedRule {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!fm) return { name, alwaysApply: true, globs: [], body: raw.trim() };
  const meta = fm[1]!;
  const body = fm[2]!.trim();
  const explicitTrue = /^\s*alwaysApply:\s*true\b/im.test(meta);
  const explicitFalse = /^\s*alwaysApply:\s*false\b/im.test(meta);
  const descMatch = /^\s*description:\s*(.+)/im.exec(meta);
  const description = descMatch?.[1]?.trim().replace(/^["']|["']$/g, "");
  const globMatch = /globs:\s*(.+)/i.exec(meta);
  const globs = globMatch
    ? globMatch[1]!
        .replace(/[[\]"']/g, "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const alwaysApply = explicitTrue ? true : explicitFalse ? false : globs.length === 0;
  return { name, ...(description ? { description } : {}), alwaysApply, globs, body };
}

/** Load `.iris/rules/*.mdc` (and `.cursor/rules/*.mdc`) matching `alwaysApply` or any active file glob. */
export function loadScopedRules(repoRoot: string, activeFiles: string[] = []): string {
  const absRoot = resolve(repoRoot);
  const dirs = [join(absRoot, ".iris", "rules"), join(absRoot, ".cursor", "rules")];
  const out: string[] = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    let files: string[] = [];
    try {
      files = readdirSync(dir)
        .filter((f) => f.endsWith(".mdc"))
        .sort();
    } catch {
      continue;
    }
    for (const file of files) {
      try {
        const rule = parseMdc(file, readFileSync(join(dir, file), "utf8"));
        if (!rule.body) continue;
        const matchesGlob =
          rule.alwaysApply ||
          activeFiles.some((f) =>
            rule.globs.some((g) => globToRegExp(g).test(f.replace(/\\/g, "/"))),
          );
        if (matchesGlob) out.push(`### Rule (${rule.name})\n${rule.body.slice(0, 1400)}`);
      } catch {
        /* ignore malformed rule */
      }
    }
  }
  return out.join("\n\n").slice(0, 5000);
}

const readMtimes = new Map<string, number>();
const MAX_READ_MTIMES = 500;

/** Record the mtime of a file when `read_file` reads it so stale-file edits are caught. */
export function recordFileRead(absPath: string): void {
  const key = resolve(absPath);
  if (!existsSync(key)) return;
  try {
    if (readMtimes.has(key)) readMtimes.delete(key);
    readMtimes.set(key, statSync(key).mtimeMs);
    if (readMtimes.size > MAX_READ_MTIMES) {
      const oldest = readMtimes.keys().next().value;
      if (oldest) readMtimes.delete(oldest);
    }
  } catch {
    /* ignore */
  }
}

/** Guard against editing a file whose on-disk mtime changed since it was read (or unread if strict). */
export function checkFileGuard(
  absPath: string,
  opts: { root?: string; requirePriorRead?: boolean } = {},
): string | null {
  const key = resolve(absPath);
  if (!existsSync(key)) return null;
  const rel = opts.root ? relative(resolve(opts.root), key).replace(/\\/g, "/") : key;
  const seen = readMtimes.get(key);
  if (seen === undefined) {
    return opts.requirePriorRead
      ? `Read-before-edit guard: call read_file on ${rel} before modifying it.`
      : null;
  }
  try {
    const now = statSync(key).mtimeMs;
    if (Math.abs(now - seen) > 1) {
      return `Stale-file guard: ${rel} was modified on disk since your last read_file. Re-read it before editing.`;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function clearFileReadTracker(): void {
  readMtimes.clear();
}
