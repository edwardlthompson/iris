import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";
import type * as tsTypes from "typescript";

const ts = createRequire(import.meta.url)("typescript") as typeof tsTypes;
const TS_AST_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);

/** Search TS/JS call/identifier AST nodes matching a callee or pattern, ignoring comments/strings (A-012). */
export function structuralSearchTsAst(
  root: string,
  calleePattern: string,
  maxMatches = 80,
): StructuralMatch[] {
  const absRoot = resolve(root);
  const needle = calleePattern.trim();
  if (!existsSync(absRoot) || !needle) return [];
  const matches: StructuralMatch[] = [];
  for (const abs of walkFiles(absRoot)) {
    if (matches.length >= maxMatches) break;
    if (!TS_AST_EXTS.has(extname(abs).toLowerCase())) continue;
    let text = "";
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    if (text.length > 250_000) continue;
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true);
    const rel = abs.slice(absRoot.length + 1).replace(/\\/g, "/");
    const visit = (node: tsTypes.Node) => {
      if (matches.length >= maxMatches) return;
      if (ts.isCallExpression(node)) {
        const exprText = node.expression.getText(sf);
        if (exprText === needle || exprText.endsWith(`.${needle}`)) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          matches.push({
            file: rel,
            line: line + 1,
            snippet: node.getText(sf).slice(0, 200),
            captures: {
              CALLEE: exprText,
              ARGS: node.arguments.map((a) => a.getText(sf)).join(", "),
            },
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return matches;
}

const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".py", ".go", ".rs"]);
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "target",
  ".venv",
  "__pycache__",
]);

export type StructuralMatch = {
  file: string;
  line: number;
  snippet: string;
  captures: Record<string, string>;
};

/** Compile a structural wildcard pattern (e.g. `console.log($MSG)`) into a capture-preserving RegExp (A-012). */
export function compileStructuralPattern(pattern: string): { regex: RegExp; vars: string[] } {
  const vars: string[] = [];
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, (m) => (m === "$" ? "$" : `\\${m}`))
    .replace(/\$([A-Z][A-Z0-9_]*)/g, (_m, name: string) => {
      if (!vars.includes(name)) {
        vars.push(name);
        return `(?<${name}>[\\s\\S]+?)`;
      }
      return `\\k<${name}>`;
    })
    .replace(/\\?\s+/g, "\\s+");
  return { regex: new RegExp(escaped, "g"), vars };
}

function walkFiles(root: string, dir = root, out: string[] = []): string[] {
  if (out.length >= 400) return out;
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const abs = join(dir, name);
    try {
      const st = readdirSync(abs);
      void st;
      walkFiles(root, abs, out);
    } catch {
      if (CODE_EXTS.has(extname(name))) out.push(abs);
    }
    if (out.length >= 400) break;
  }
  return out;
}

/** Search across TS/JS/Py/Go/Rs files using `$VAR` structural patterns (A-012). */
export function structuralSearch(
  root: string,
  pattern: string,
  maxMatches = 80,
): StructuralMatch[] {
  const absRoot = resolve(root);
  if (!existsSync(absRoot) || !pattern.trim()) return [];
  const { regex, vars } = compileStructuralPattern(pattern.trim());
  const matches: StructuralMatch[] = [];
  for (const abs of walkFiles(absRoot)) {
    if (matches.length >= maxMatches) break;
    let text = "";
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    if (text.length > 250_000) continue;
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const line = text.slice(0, m.index).split(/\r?\n/).length;
      const captures: Record<string, string> = {};
      for (const v of vars) captures[v] = m.groups?.[v] ?? "";
      matches.push({
        file: abs.slice(absRoot.length + 1).replace(/\\/g, "/"),
        line,
        snippet: m[0].slice(0, 200),
        captures,
      });
      if (matches.length >= maxMatches) break;
      if (m[0].length === 0) regex.lastIndex += 1;
    }
  }
  return matches;
}

/** Preview or apply structural `$VAR` replacements across code files (A-012). */
export function structuralReplace(
  root: string,
  pattern: string,
  replacement: string,
  apply = false,
): {
  filesChanged: number;
  replacements: number;
  previews: Array<{ file: string; count: number }>;
} {
  const absRoot = resolve(root);
  const { regex } = compileStructuralPattern(pattern.trim());
  const jsRepl = replacement.replace(/\$([A-Z][A-Z0-9_]*)/g, "$<$1>");
  let filesChanged = 0;
  let replacements = 0;
  const previews: Array<{ file: string; count: number }> = [];
  for (const abs of walkFiles(absRoot)) {
    let text = "";
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    if (text.length > 250_000) continue;
    let count = 0;
    const next = text.replace(regex, (...args) => {
      count += 1;
      const groups = args[args.length - 1] as Record<string, string>;
      return jsRepl.replace(/\$<([A-Z][A-Z0-9_]*)>/g, (_m, g: string) => groups?.[g] ?? "");
    });
    if (count > 0) {
      filesChanged += 1;
      replacements += count;
      previews.push({ file: abs.slice(absRoot.length + 1).replace(/\\/g, "/"), count });
      if (apply) writeFileSync(abs, next, "utf8");
    }
  }
  return { filesChanged, replacements, previews };
}
