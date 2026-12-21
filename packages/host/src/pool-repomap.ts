import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { promisify } from "node:util";
import type tsType from "typescript";

const ts = createRequire(import.meta.url)("typescript") as typeof tsType;

const execFileAsync = promisify(execFile);
const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".py", ".go", ".rs"]);

interface FileGraphNode {
  path: string;
  imports: string[];
  symbols: string[];
}

function extractTsInfo(rel: string, content: string): { imports: string[]; symbols: string[] } {
  const sf = ts.createSourceFile(rel, content, ts.ScriptTarget.Latest, false);
  const imports: string[] = [];
  const symbols: string[] = [];
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
      imports.push(st.moduleSpecifier.text);
    }
    const isExp =
      ts.canHaveModifiers(st) &&
      ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!isExp) continue;
    if (
      (ts.isFunctionDeclaration(st) ||
        ts.isClassDeclaration(st) ||
        ts.isInterfaceDeclaration(st) ||
        ts.isTypeAliasDeclaration(st)) &&
      st.name
    ) {
      symbols.push(st.name.text);
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) symbols.push(d.name.text);
      }
    }
  }
  return { imports, symbols };
}

const PY_AST_SCRIPT = [
  "import ast,json,sys",
  "src=sys.stdin.read()",
  "t=ast.parse(src)",
  "imps=[];syms=[]",
  "for n in t.body:",
  "  if isinstance(n,ast.Import):",
  "    for a in n.names: imps.append(a.name.replace('.','/'))",
  "  elif isinstance(n,ast.ImportFrom) and n.module: imps.append(n.module.replace('.','/'))",
  "  elif isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef)) and not n.name.startswith('_'): syms.append(n.name)",
  "print(json.dumps({'imports':imps,'symbols':syms}))",
].join("\n");

function extractPyInfo(content: string): { imports: string[]; symbols: string[] } {
  for (const exe of ["python", "python3"]) {
    try {
      const out = execFileSync(exe, ["-c", PY_AST_SCRIPT], {
        input: content,
        encoding: "utf8",
        windowsHide: true,
        timeout: 1500,
      });
      const parsed = JSON.parse(out) as { imports?: string[]; symbols?: string[] };
      if (Array.isArray(parsed.imports) && Array.isArray(parsed.symbols)) {
        return { imports: parsed.imports, symbols: parsed.symbols };
      }
    } catch {
      /* fallback to next python or regex */
    }
  }
  const imports: string[] = [];
  const symbols: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const im = /^(?:from\s+([.\w]+)\s+import|import\s+([\w.]+))/.exec(line);
    if (im) imports.push((im[1] || im[2] || "").replace(/\./g, "/"));
    const sym = /^(?:def|class)\s+([A-Za-z_]\w*)/.exec(line);
    if (sym?.[1] && !sym[1].startsWith("_")) symbols.push(sym[1]);
  }
  return { imports, symbols };
}

function extractGoInfo(content: string): { imports: string[]; symbols: string[] } {
  const imports: string[] = [];
  const symbols: string[] = [];
  let inImportBlock = false;
  for (const line of content.split(/\r?\n/)) {
    const t = line.trim();
    if (/^import\s*\(/.test(t)) {
      inImportBlock = true;
      continue;
    }
    if (inImportBlock) {
      if (t.startsWith(")")) inImportBlock = false;
      else {
        const m = /"([^"]+)"/.exec(t);
        if (m?.[1]) imports.push(`./${m[1].split("/").slice(-1)[0]}`);
      }
      continue;
    }
    const singleImp = /^import\s+(?:\w+\s+)?"([^"]+)"/.exec(t);
    if (singleImp?.[1]) imports.push(`./${singleImp[1].split("/").slice(-1)[0]}`);
    const sym = /^(?:func\s+(?:\([^)]*\)\s*)?|type\s+)([A-Z]\w*)/.exec(line);
    if (sym?.[1]) symbols.push(sym[1]);
  }
  return { imports, symbols };
}

/** Public top-level Rust items and local crate/mod dependencies. */
function extractRustInfo(content: string): { imports: string[]; symbols: string[] } {
  const imports: string[] = [];
  const symbols: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const modDecl = /^(?:pub(?:\([^)]*\))?\s+)?mod\s+([a-z_][a-z0-9_]*)\s*;/i.exec(line.trim());
    if (modDecl?.[1]) imports.push(`./${modDecl[1]}.rs`);
    const useCrate = /^use\s+(?:crate|self|super)::([a-z_][a-z0-9_]*)/i.exec(line.trim());
    if (useCrate?.[1]) imports.push(`./${useCrate[1]}.rs`);
    const sym =
      /^pub(?:\([^)]*\))?\s+(?:async\s+|unsafe\s+|const\s+)?(?:fn|struct|enum|trait|type|mod|const|static)\s+([A-Za-z_]\w*)/.exec(
        line,
      );
    if (sym?.[1]) symbols.push(sym[1]);
  }
  return { imports, symbols };
}

function extractInfo(rel: string, raw: string): { imports: string[]; symbols: string[] } {
  switch (extname(rel)) {
    case ".py":
      return extractPyInfo(raw);
    case ".go":
      return extractGoInfo(raw);
    case ".rs":
      return extractRustInfo(raw);
    default:
      return extractTsInfo(rel, raw);
  }
}

function resolveRelImport(fromFile: string, spec: string, trackedSet: Set<string>): string | null {
  if (!spec.startsWith(".")) return null;
  const base = join(dirname(fromFile), spec).replace(/\\/g, "/").replace(/\.js$/, "");
  for (const cand of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.rs`,
    `${base}.go`,
    `${base}/mod.rs`,
    `${base}/index.ts`,
    `${base}/index.js`,
  ]) {
    if (trackedSet.has(cand)) return cand;
  }
  return null;
}

/** Build a PageRank-weighted symbol & dependency repo map over tracked source files. */
export async function buildRepoMap(root: string, maxFiles = 20): Promise<string> {
  const absRoot = resolve(root);
  const out = await execFileAsync("git", ["ls-files"], {
    cwd: absRoot,
    windowsHide: true,
    timeout: 5_000,
  }).catch(() => null);
  const tracked = (out?.stdout || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((f) => CODE_EXTS.has(extname(f)) && !f.includes(".test.") && !f.includes(".spec."))
    .slice(0, 600);
  if (!tracked.length) return "";
  const trackedSet = new Set(tracked);
  const nodes = new Map<string, FileGraphNode>();
  for (const rel of tracked) {
    const abs = join(absRoot, rel);
    if (!existsSync(abs)) continue;
    const raw = readFileSync(abs, "utf8").slice(0, 40_000);
    const info = extractInfo(rel, raw);
    const resolved = info.imports
      .map((s) => resolveRelImport(rel, s, trackedSet))
      .filter((x): x is string => Boolean(x));
    nodes.set(rel, { path: rel, imports: resolved, symbols: info.symbols.slice(0, 8) });
  }
  const N = nodes.size || 1;
  let ranks = new Map<string, number>([...nodes.keys()].map((k) => [k, 1 / N]));
  const inEdges = new Map<string, string[]>();
  for (const n of nodes.values()) {
    for (const target of n.imports) {
      const arr = inEdges.get(target) || [];
      arr.push(n.path);
      inEdges.set(target, arr);
    }
  }
  for (let i = 0; i < 8; i++) {
    const next = new Map<string, number>();
    for (const k of nodes.keys()) {
      let sum = 0;
      for (const src of inEdges.get(k) || []) {
        const outDeg = nodes.get(src)?.imports.length || 1;
        sum += (ranks.get(src) || 0) / outDeg;
      }
      next.set(k, 0.15 / N + 0.85 * sum);
    }
    ranks = next;
  }
  const top = [...nodes.values()]
    .sort((a, b) => (ranks.get(b.path) || 0) - (ranks.get(a.path) || 0))
    .slice(0, maxFiles);
  return top
    .map((n) => `- ${n.path}${n.symbols.length ? `: ${n.symbols.join(", ")}` : ""}`)
    .join("\n");
}
