import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import type * as tsTypes from "typescript";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const ts = createRequire(import.meta.url)("typescript") as typeof tsTypes;

export type LspAction = "hover" | "go_to_definition" | "rename_symbol";

export interface LspInput {
  action: LspAction;
  path: string;
  line: number;
  column: number;
  newName?: string;
}

function makeTsService(root: string, targetAbs: string): tsTypes.LanguageService {
  const cfgPath = ts.findConfigFile(dirname(targetAbs), ts.sys.fileExists, "tsconfig.json");
  let fileNames = [targetAbs];
  let options: tsTypes.CompilerOptions = {
    allowJs: true,
    checkJs: false,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
  };
  if (cfgPath) {
    const raw = ts.readConfigFile(cfgPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(raw.config, ts.sys, dirname(cfgPath));
    fileNames = parsed.fileNames.includes(targetAbs)
      ? parsed.fileNames
      : [...parsed.fileNames, targetAbs];
    options = parsed.options;
  } else {
    const found = ts.sys.readDirectory(
      root,
      [".ts", ".tsx", ".js", ".jsx"],
      ["node_modules", ".git", "dist"],
    );
    if (found.length) fileNames = found.includes(targetAbs) ? found : [...found, targetAbs];
  }
  const versions = new Map<string, string>();
  const host: tsTypes.LanguageServiceHost = {
    getScriptFileNames: () => fileNames,
    getScriptVersion: (f) => versions.get(f) ?? "0",
    getScriptSnapshot: (f) =>
      existsSync(f) ? ts.ScriptSnapshot.fromString(readFileSync(f, "utf8")) : undefined,
    getCurrentDirectory: () => root,
    getCompilationSettings: () => options,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
  };
  return ts.createLanguageService(host, ts.createDocumentRegistry());
}

function posFromLineCol(text: string, line: number, column: number): number {
  const sf = ts.createSourceFile("tmp.ts", text, ts.ScriptTarget.Latest, false);
  const safeLine = Math.max(
    0,
    Math.min(line - 1, sf.getLineAndCharacterOfPosition(text.length).line),
  );
  return sf.getPositionOfLineAndCharacter(safeLine, Math.max(0, column - 1));
}

function formatLoc(root: string, fileName: string, span: tsTypes.TextSpan): string {
  const text = existsSync(fileName) ? readFileSync(fileName, "utf8") : "";
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false);
  const lc = sf.getLineAndCharacterOfPosition(span.start);
  const rel = relative(root, fileName).replace(/\\/g, "/");
  const lineText = (text.split(/\r?\n/)[lc.line] || "").trim().slice(0, 140);
  return `${rel}:${lc.line + 1}:${lc.character + 1} ${lineText}`;
}

/** Run TypeScript/JS LSP queries (`hover`, `go_to_definition`, `rename_symbol`) inside the locked repo. */
export async function runLspTool(input: LspInput, root = lockedRepo().path): Promise<string> {
  const absRoot = resolve(root);
  const loc = resolveLockedPath(input.path, absRoot);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  if (!existsSync(loc.abs)) return `File not found: ${loc.clean}`;
  const text = readFileSync(loc.abs, "utf8");
  const pos = posFromLineCol(text, Number(input.line || 1), Number(input.column || 1));
  const svc = makeTsService(absRoot, loc.abs);
  if (input.action === "hover") {
    const info = svc.getQuickInfoAtPosition(loc.abs, pos);
    if (!info) return `No type/symbol info at ${loc.clean}:${input.line}:${input.column}`;
    const sig = ts.displayPartsToString(info.displayParts);
    const docs = ts.displayPartsToString(info.documentation);
    return docs ? `${sig}\n\n${docs}` : sig;
  }
  if (input.action === "go_to_definition") {
    const defs = svc.getDefinitionAtPosition(loc.abs, pos) || [];
    if (!defs.length) return `No definition found at ${loc.clean}:${input.line}:${input.column}`;
    return defs
      .slice(0, 12)
      .map((d) => formatLoc(absRoot, d.fileName, d.textSpan))
      .join("\n");
  }
  if (input.action === "rename_symbol") {
    const next = String(input.newName || "").trim();
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(next)) return "Rejected: invalid newName identifier.";
    const locs = svc.findRenameLocations(loc.abs, pos, false, false) || [];
    if (!locs.length) return `No renameable symbol at ${loc.clean}:${input.line}:${input.column}`;
    const byFile = new Map<string, tsTypes.TextSpan[]>();
    for (const r of locs) {
      if (!resolve(r.fileName).startsWith(absRoot)) continue;
      const arr = byFile.get(r.fileName) || [];
      arr.push(r.textSpan);
      byFile.set(r.fileName, arr);
    }
    for (const [file, spans] of byFile.entries()) {
      let src = readFileSync(file, "utf8");
      for (const sp of [...spans].sort((a, b) => b.start - a.start)) {
        src = src.slice(0, sp.start) + next + src.slice(sp.start + sp.length);
      }
      writeFileSync(file, src, "utf8");
    }
    return `Renamed symbol to ${next} across ${byFile.size} file(s) (${locs.length} occurrence(s)).`;
  }
  return `Unknown LSP action: ${String(input.action)}`;
}
