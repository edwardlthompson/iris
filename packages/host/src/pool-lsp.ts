import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type * as tsTypes from "typescript";
import { resolveLockedPath } from "./pool-agent-tools.js";
import {
  queryUntilReady,
  serverAvailable,
  withWarmLspSession,
  type LspTextEdit,
} from "./pool-lsp-client.js";
import { lockedRepo } from "./workspace-lock.js";

const ts = createRequire(import.meta.url)("typescript") as typeof tsTypes;

export type LspAction =
  | "hover"
  | "go_to_definition"
  | "rename_symbol"
  | "code_actions"
  | "find_references"
  | "document_symbols"
  | "workspace_symbols"
  | "call_hierarchy"
  | "type_hierarchy"
  | "folding_ranges"
  | "inlay_hints";

export interface LspInput {
  action: LspAction;
  path: string;
  line: number;
  column: number;
  newName?: string;
  /** Rename and fix. False previews without writing. Default true, which is what the agent gets. */
  apply?: boolean;
  /** Code actions only. 0 or absent lists the fixes at the position; 1 or more picks that fix from the list. */
  index?: number;
  /** Code actions only. The fix title the owner previewed. Apply refuses when the fix at `index` has changed since. */
  expect?: string | undefined;
}

/** One quick fix at a position: a TypeScript fix (such as an auto-import) or an ESLint fix. */
interface CodeFix {
  title: string;
  edits: FileEdits;
}

/** One planned change: replace `[start, end)` of a file with `text`. Offsets are UTF-16 indexes into the file. */
interface FileEdit {
  start: number;
  end: number;
  text: string;
}
type FileEdits = Map<string, FileEdit[]>;

const TS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
const SKIP_DIRS = ["node_modules", ".git", "dist", "build", "out", "coverage", "target", ".turbo"];
const DEFAULT_TS_OPTIONS: tsTypes.CompilerOptions = {
  allowJs: true,
  checkJs: false,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
};

interface ServerSpec {
  lang: string;
  name: string;
  cmd: string;
  args: string[];
  /** A command that exits 0 when the server is installed. */
  probe: string[];
  install: string;
}
const SERVERS: Record<string, ServerSpec> = {
  ".py": {
    lang: "python",
    name: "pyright",
    cmd: "pyright-langserver",
    args: ["--stdio"],
    probe: ["pyright", "--version"],
    install: "Install pyright to enable Python code intelligence.",
  },
  ".rs": {
    lang: "rust",
    name: "rust-analyzer",
    cmd: "rust-analyzer",
    args: [],
    probe: ["rust-analyzer", "--version"],
    install: "Run `rustup component add rust-analyzer` to enable Rust code intelligence.",
  },
  ".go": {
    lang: "go",
    name: "gopls",
    cmd: "gopls",
    args: [],
    probe: ["gopls", "version"],
    install: "Install gopls to enable Go code intelligence.",
  },
};

/** Builds a TypeScript service. `workspace` covers every TS/JS file under `root`, so a rename reaches other packages. */
function makeTsService(
  root: string,
  targetAbs: string,
  workspace: boolean,
): tsTypes.LanguageService {
  const cfgPath = ts.findConfigFile(dirname(targetAbs), ts.sys.fileExists, "tsconfig.json");
  let options = DEFAULT_TS_OPTIONS;
  let projectFiles: string[];
  if (cfgPath) {
    const raw = ts.readConfigFile(cfgPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(raw.config, ts.sys, dirname(cfgPath));
    options = parsed.options;
    projectFiles = parsed.fileNames;
  } else {
    projectFiles = ts.sys.readDirectory(
      root,
      [".ts", ".tsx", ".js", ".jsx"],
      ["node_modules", ".git", "dist"],
    );
  }
  if (workspace) projectFiles = ts.sys.readDirectory(root, TS_EXTS, SKIP_DIRS);
  const fileNames = [...new Set([...projectFiles, targetAbs].map((f) => resolve(f)))];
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

function relPath(root: string, file: string): string {
  return relative(root, file).split(sep).join("/");
}

function formatLoc(root: string, fileName: string, span: tsTypes.TextSpan): string {
  const text = existsSync(fileName) ? readFileSync(fileName, "utf8") : "";
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false);
  const lc = sf.getLineAndCharacterOfPosition(span.start);
  const lineText = (text.split(/\r?\n/)[lc.line] || "").trim().slice(0, 140);
  return `${relPath(root, fileName)}:${lc.line + 1}:${lc.character + 1} ${lineText}`;
}

/** A reference list shows at most this many lines. The header still counts every reference. */
const MAX_REFERENCES = 100;

/** One use of a symbol: its file, and the 0-based line and character where it starts. */
interface RefSite {
  file: string;
  line: number;
  character: number;
}

function bySite(a: RefSite, b: RefSite): number {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  return a.line - b.line || a.character - b.character;
}

/** "References at <where> (n):" then one line per use, sorted by file and position, capped at MAX_REFERENCES. */
function referenceList(root: string, where: string, sites: RefSite[]): string {
  if (!sites.length) return `No references found at ${where}`;
  const sorted = [...sites].sort(bySite);
  const fileLines = new Map<string, string[]>();
  const rows = sorted.slice(0, MAX_REFERENCES).map((s) => {
    let lines = fileLines.get(s.file);
    if (!lines) {
      lines = existsSync(s.file) ? readFileSync(s.file, "utf8").split(/\r?\n/) : [];
      fileLines.set(s.file, lines);
    }
    const lineText = (lines[s.line] || "").trim().slice(0, 140);
    return `${relPath(root, s.file)}:${s.line + 1}:${s.character + 1} ${lineText}`;
  });
  const more = sorted.length - rows.length;
  return [
    `References at ${where} (${sorted.length}):`,
    ...rows,
    ...(more > 0 ? [`${more} more not shown`] : []),
  ].join("\n");
}

/** Every use of the symbol at `pos` across the locked repo, from the TypeScript service. */
function tsReferenceSites(root: string, abs: string, pos: number): RefSite[] {
  const svc = makeTsService(root, abs, true);
  const texts = new Map<string, string>();
  const out: RefSite[] = [];
  for (const group of svc.findReferences(abs, pos) ?? []) {
    for (const ref of group.references) {
      const file = resolve(ref.fileName);
      if (!insideRoot(file, root) || !existsSync(file)) continue;
      let text = texts.get(file);
      if (text === undefined) {
        text = readFileSync(file, "utf8");
        texts.set(file, text);
      }
      const before = text.slice(0, ref.textSpan.start);
      out.push({
        file,
        line: before.split("\n").length - 1,
        character: ref.textSpan.start - (before.lastIndexOf("\n") + 1),
      });
    }
  }
  return out;
}

/** The TypeScript rename plan: every occurrence the service finds in the workspace, inside `root`. */
function tsRenamePlan(root: string, abs: string, pos: number, next: string): FileEdits {
  const svc = makeTsService(root, abs, true);
  const locs = svc.findRenameLocations(abs, pos, false, false) || [];
  const edits: FileEdits = new Map();
  for (const r of locs) {
    const file = resolve(r.fileName);
    if (!insideRoot(file, root)) continue;
    const bucket = edits.get(file) ?? [];
    bucket.push({
      start: r.textSpan.start,
      end: r.textSpan.start + r.textSpan.length,
      text: `${r.prefixText ?? ""}${next}${r.suffixText ?? ""}`,
    });
    edits.set(file, bucket);
  }
  return edits;
}

/** Writes each file's edits, last offset first, so the earlier offsets stay valid. */
function writeEdits(edits: FileEdits): void {
  for (const [file, list] of edits) {
    let src = readFileSync(file, "utf8");
    for (const e of [...list].sort((a, b) => b.start - a.start)) {
      src = src.slice(0, e.start) + e.text + src.slice(e.end);
    }
    writeFileSync(file, src, "utf8");
  }
}

/** Lists the files and counts (preview), or writes the edits (apply). Shared by the TypeScript and server paths. */
function applyOrPreview(next: string, root: string, edits: FileEdits, apply: boolean): string {
  let occurrences = 0;
  const rows: string[] = [];
  for (const [file, list] of edits) {
    occurrences += list.length;
    rows.push(`${relPath(root, file)} ×${list.length}`);
  }
  if (apply) {
    writeEdits(edits);
    return `Renamed symbol to ${next} across ${edits.size} file(s) (${occurrences} occurrence(s)).`;
  }
  return `Would rename to ${next} across ${edits.size} file(s) (${occurrences} occurrence(s)):\n${rows.join("\n")}`;
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function offsetAt(
  text: string,
  starts: number[],
  pos: { line: number; character: number },
): number {
  const line = Math.min(Math.max(0, pos.line), starts.length - 1);
  const lineStart = starts[line] ?? 0;
  const lineEnd = starts[line + 1] ?? text.length;
  return Math.min(lineStart + Math.max(0, pos.character), lineEnd);
}

/** Turns an LSP WorkspaceEdit (`changes` or `documentChanges`) into offsets, keeping only files inside `root`. */
function workspaceEditToEdits(root: string, edit: unknown): FileEdits {
  const out: FileEdits = new Map();
  const e = (edit ?? {}) as {
    changes?: Record<string, LspTextEdit[]>;
    documentChanges?: Array<{ textDocument?: { uri: string }; edits?: LspTextEdit[] }>;
  };
  const groups: Array<[string, LspTextEdit[]]> = Object.entries(e.changes ?? {});
  for (const dc of e.documentChanges ?? []) {
    if (dc.textDocument && dc.edits) groups.push([dc.textDocument.uri, dc.edits]);
  }
  for (const [uri, list] of groups) {
    const file = uriPath(uri);
    if (!file || !insideRoot(file, root)) continue;
    const text = readFileSync(file, "utf8");
    const starts = lineStarts(text);
    const bucket = out.get(file) ?? [];
    for (const te of list) {
      bucket.push({
        start: offsetAt(text, starts, te.range.start),
        end: offsetAt(text, starts, te.range.end),
        text: te.newText,
      });
    }
    out.set(file, bucket);
  }
  return out;
}

/** True when `file` is inside `root`. Windows drive letters come back in either case from different tools. */
function insideRoot(file: string, root: string): boolean {
  const f = resolve(file);
  const r = resolve(root);
  return process.platform === "win32"
    ? f.toLowerCase().startsWith(r.toLowerCase())
    : f.startsWith(r);
}

function uriPath(uri: string): string | undefined {
  return uri.startsWith("file:") ? resolve(fileURLToPath(uri)) : undefined;
}

/** Hover contents come as markup, a plain string, or an array of either. */
function hoverText(contents: unknown): string {
  if (typeof contents === "string") return contents.trim();
  if (Array.isArray(contents)) return contents.map(hoverText).filter(Boolean).join("\n\n");
  if (contents && typeof contents === "object" && "value" in contents) {
    return String((contents as { value: unknown }).value).trim();
  }
  return "";
}

interface LocationLike {
  uri: string;
  range: { start: { line: number; character: number } };
}

/** Definitions come as one Location, a list of Locations, or LocationLinks. */
function toLocations(def: unknown): LocationLike[] {
  const list: unknown[] = Array.isArray(def) ? def : def ? [def] : [];
  const out: LocationLike[] = [];
  for (const item of list) {
    const x = item as {
      uri?: string;
      range?: LocationLike["range"];
      targetUri?: string;
      targetSelectionRange?: LocationLike["range"];
      targetRange?: LocationLike["range"];
    };
    const uri = x.uri ?? x.targetUri;
    const range = x.range ?? x.targetSelectionRange ?? x.targetRange;
    if (uri && range) out.push({ uri, range });
  }
  return out;
}

/** Joins a title onto one line, so the list shows one fix per line. */
function oneLine(text: string): string {
  return text.replace(/\s*\r?\n\s*/g, " ").trim();
}

/** Turns TypeScript file changes into edits. Undefined for a fix that creates a file or reaches outside `root`. */
function textChangesToEdits(
  root: string,
  changes: readonly tsTypes.FileTextChanges[],
): FileEdits | undefined {
  const out: FileEdits = new Map();
  for (const change of changes) {
    const file = resolve(change.fileName);
    if (!insideRoot(file, root) || !existsSync(file)) return undefined;
    const bucket = out.get(file) ?? [];
    for (const tc of change.textChanges) {
      bucket.push({ start: tc.span.start, end: tc.span.start + tc.span.length, text: tc.newText });
    }
    out.set(file, bucket);
  }
  return out.size ? out : undefined;
}

/** TypeScript's own fixes for the diagnostics at `pos`, such as adding a missing import. */
function tsCodeFixes(root: string, abs: string, pos: number): CodeFix[] {
  const svc = makeTsService(root, abs, false);
  const problems = [...svc.getSyntacticDiagnostics(abs), ...svc.getSemanticDiagnostics(abs)].filter(
    (d) => d.start !== undefined && pos >= d.start && pos <= d.start + (d.length ?? 0),
  );
  const formatOptions = ts.getDefaultFormatCodeSettings();
  const out: CodeFix[] = [];
  const seen = new Set<string>();
  for (const d of problems) {
    const start = d.start ?? 0;
    let fixes: readonly tsTypes.CodeFixAction[] = [];
    try {
      fixes = svc.getCodeFixesAtPosition(
        abs,
        start,
        start + (d.length ?? 0),
        [d.code],
        formatOptions,
        {},
      );
    } catch {
      continue; // TypeScript has no fix for this diagnostic at this position.
    }
    for (const fix of fixes) {
      const edits = textChangesToEdits(root, fix.changes);
      if (!edits) continue;
      const title = oneLine(fix.description);
      const key = `${title}\u0000${JSON.stringify([...edits])}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ title, edits });
    }
  }
  return out;
}

interface EslintMessage {
  ruleId: string | null;
  message: string;
  line?: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
  fix?: { range: [number, number]; text: string };
}
interface EslintResult {
  messages: EslintMessage[];
}
interface EslintClass {
  new (options: { cwd: string }): {
    lintText(text: string, options: { filePath: string }): Promise<EslintResult[]>;
  };
}

/** ESLint's fixable problems at `pos`, from the locked repo's own config. Empty when the repo has no config. */
async function eslintFixes(
  root: string,
  abs: string,
  text: string,
  pos: number,
): Promise<CodeFix[]> {
  let results: EslintResult[];
  try {
    const { ESLint } = createRequire(import.meta.url)("eslint") as { ESLint: EslintClass };
    results = await new ESLint({ cwd: root }).lintText(text, { filePath: abs });
  } catch {
    return []; // ESLint is not available, or the repo has no config for this file.
  }
  const out: CodeFix[] = [];
  for (const result of results) {
    for (const m of result.messages) {
      if (!m.ruleId || !m.fix) continue;
      const start = posFromLineCol(text, m.line ?? 1, m.column ?? 1);
      const end = posFromLineCol(text, m.endLine ?? m.line ?? 1, m.endColumn ?? m.column ?? 1);
      if (pos < start || pos > end) continue;
      const edits: FileEdits = new Map([
        [abs, [{ start: m.fix.range[0], end: m.fix.range[1], text: m.fix.text }]],
      ]);
      out.push({ title: oneLine(`Fix ${m.ruleId}: ${m.message}`), edits });
    }
  }
  return out;
}

function fileRows(root: string, edits: FileEdits): string {
  return [...edits].map(([file, list]) => `${relPath(root, file)} ×${list.length}`).join("\n");
}

function editCount(edits: FileEdits): number {
  let n = 0;
  for (const list of edits.values()) n += list.length;
  return n;
}

/** Lists the fixes at the position (index 0), previews one (apply false), or writes one (apply not false). */
async function runCodeActions(
  input: LspInput,
  root: string,
  abs: string,
  clean: string,
): Promise<string> {
  const index = Number(input.index ?? 0);
  if (!Number.isInteger(index) || index < 0)
    return "Rejected: index must be a whole number; 0 lists the fixes.";
  const text = readFileSync(abs, "utf8");
  const pos = posFromLineCol(text, Number(input.line || 1), Number(input.column || 1));
  const where = `${clean}:${input.line}:${input.column}`;
  const fixes = [...tsCodeFixes(root, abs, pos), ...(await eslintFixes(root, abs, text, pos))];
  if (index === 0) {
    if (!fixes.length) return `No code actions at ${where}`;
    const rows = fixes.map((f, i) => `${i + 1}. ${f.title}`);
    return `Code actions at ${where} (${fixes.length}):\n${rows.join("\n")}\nGive a number from this list to preview that fix, then apply it.`;
  }
  const fix = fixes[index - 1];
  if (!fix) return `No code action ${index} at ${where}. Run Code actions again to see the list.`;
  if (input.expect !== undefined && input.expect !== fix.title) {
    return `The fixes changed since the preview, so nothing was written. Preview fix ${index} again.`;
  }
  if (input.apply === false)
    return `Would apply fix ${index}: ${fix.title}\n${fileRows(root, fix.edits)}`;
  writeEdits(fix.edits);
  return `Applied fix ${index}: ${fix.title} in ${fix.edits.size} file(s) (${editCount(fix.edits)} edit(s)).`;
}

/** A larger repo opens only this many peers; the rest rely on the server's own workspace index. */
const MAX_PEER_FILES = 200;

/** The repo's other files of the same language, so a rename or reference search sees them as open documents. */
function peerFiles(root: string, abs: string): Array<{ file: string; text: string }> {
  const target = resolve(abs);
  return ts.sys
    .readDirectory(root, [extname(abs)], SKIP_DIRS)
    .map((f) => resolve(f))
    .filter((f) => f !== target)
    .slice(0, MAX_PEER_FILES)
    .map((file) => ({ file, text: readFileSync(file, "utf8") }));
}

async function runServerTool(
  input: LspInput,
  root: string,
  abs: string,
  clean: string,
  server: ServerSpec,
  next: string,
): Promise<string> {
  const [probeCmd = "", ...probeArgs] = server.probe;
  if (!serverAvailable(probeCmd, probeArgs)) {
    return `${server.name} is not installed on this PC, so ${server.lang} code intelligence is off. ${server.install}`;
  }
  const where = `${clean}:${input.line}:${input.column}`;
  const position = {
    line: Math.max(0, Number(input.line || 1) - 1),
    character: Math.max(0, Number(input.column || 1) - 1),
  };
  const crossFile = input.action === "rename_symbol" || input.action === "find_references";
  const spec = {
    cmd: server.cmd,
    args: server.args,
    root,
    file: abs,
    languageId: server.lang,
    text: readFileSync(abs, "utf8"),
    peers: crossFile ? peerFiles(root, abs) : [],
  };
  return withWarmLspSession(spec, async (client, uri) => {
    const tdp = { textDocument: { uri }, position };
    if (input.action === "document_symbols") {
      const syms = (await queryUntilReady(client, "textDocument/documentSymbol", {
        textDocument: { uri },
      })) as Array<{ name?: string; kind?: number; range?: { start?: { line?: number } } }> | null;
      if (!Array.isArray(syms) || !syms.length) return `No document symbols in ${clean}`;
      return syms
        .slice(0, 60)
        .map((s) => `${s.name || "?"} (line ${(s.range?.start?.line ?? 0) + 1})`)
        .join("\n");
    }
    if (input.action === "workspace_symbols") {
      const q = String(input.newName || "").trim();
      const syms = (await queryUntilReady(client, "workspace/symbol", { query: q })) as Array<{
        name?: string;
        location?: { uri?: string; range?: { start?: { line?: number } } };
      }> | null;
      if (!Array.isArray(syms) || !syms.length) return `No workspace symbols matching "${q}"`;
      return syms
        .slice(0, 40)
        .map((s) => {
          const fp = s.location?.uri ? uriPath(s.location.uri) : null;
          return `${s.name || "?"} — ${fp ? relPath(root, fp) : "?"}:${(s.location?.range?.start?.line ?? 0) + 1}`;
        })
        .join("\n");
    }
    if (input.action === "code_actions") {
      const raw = (await queryUntilReady(client, "textDocument/codeAction", {
        textDocument: { uri },
        range: { start: position, end: position },
        context: { diagnostics: [] },
      })) as Array<{ title?: string; edit?: unknown }> | null;
      if (!Array.isArray(raw) || !raw.length) return `No code actions at ${where}`;
      const idx = Number(input.index ?? 0);
      if (!idx) {
        return `Code actions at ${where} (${raw.length}):\n${raw
          .slice(0, 20)
          .map((a, i) => `${i + 1}. ${a.title || "action"}`)
          .join("\n")}`;
      }
      const pick = raw[idx - 1];
      if (!pick) return `No code action ${idx} at ${where}.`;
      if (input.expect !== undefined && input.expect !== pick.title) {
        return `The fixes changed since the preview, so nothing was written.`;
      }
      const edits = workspaceEditToEdits(root, pick.edit);
      if (!edits.size) return `Action "${pick.title || idx}" has no direct WorkspaceEdit.`;
      return applyOrPreview(pick.title || `fix-${idx}`, root, edits, input.apply !== false);
    }
    if (input.action === "hover") {
      const h = (await queryUntilReady(client, "textDocument/hover", tdp)) as {
        contents?: unknown;
      } | null;
      return hoverText(h?.contents) || `No type/symbol info at ${where}`;
    }
    if (input.action === "go_to_definition") {
      const locs = toLocations(await queryUntilReady(client, "textDocument/definition", tdp));
      const shown = locs
        .map((l) => ({ file: uriPath(l.uri), at: l.range.start }))
        .filter((l): l is { file: string; at: { line: number; character: number } } =>
          Boolean(l.file),
        )
        .slice(0, 12)
        .map((l) => `${relPath(root, l.file)}:${l.at.line + 1}:${l.at.character + 1}`);
      return shown.length ? shown.join("\n") : `No definition found at ${where}`;
    }
    if (input.action === "find_references") {
      const locs = toLocations(
        await queryUntilReady(client, "textDocument/references", {
          ...tdp,
          context: { includeDeclaration: true },
        }),
      );
      const sites: RefSite[] = [];
      for (const l of locs) {
        const file = uriPath(l.uri);
        if (file && insideRoot(file, root)) {
          sites.push({ file, line: l.range.start.line, character: l.range.start.character });
        }
      }
      return referenceList(root, where, sites);
    }
    if (input.action === "call_hierarchy") {
      const items = (await queryUntilReady(
        client,
        "textDocument/prepareCallHierarchy",
        tdp,
      )) as Array<Record<string, unknown>> | null;
      if (!Array.isArray(items) || !items.length) return `No call hierarchy item at ${where}`;
      const [inc, out] = await Promise.all([
        queryUntilReady(client, "callHierarchy/incomingCalls", { item: items[0] }),
        queryUntilReady(client, "callHierarchy/outgoingCalls", { item: items[0] }),
      ]);
      const inList = Array.isArray(inc)
        ? inc.slice(0, 15).map((c) => (c as { from?: { name?: string } }).from?.name || "?")
        : [];
      const outList = Array.isArray(out)
        ? out.slice(0, 15).map((c) => (c as { to?: { name?: string } }).to?.name || "?")
        : [];
      return `Call hierarchy at ${where}:\nIncoming (${inList.length}): ${inList.join(", ") || "none"}\nOutgoing (${outList.length}): ${outList.join(", ") || "none"}`;
    }
    if (input.action === "type_hierarchy") {
      const items = (await queryUntilReady(
        client,
        "textDocument/prepareTypeHierarchy",
        tdp,
      )) as Array<Record<string, unknown>> | null;
      if (!Array.isArray(items) || !items.length) return `No type hierarchy item at ${where}`;
      const [supers, subs] = await Promise.all([
        queryUntilReady(client, "typeHierarchy/supertypes", { item: items[0] }),
        queryUntilReady(client, "typeHierarchy/subtypes", { item: items[0] }),
      ]);
      const supList = Array.isArray(supers)
        ? supers.slice(0, 15).map((t) => (t as { name?: string }).name || "?")
        : [];
      const subList = Array.isArray(subs)
        ? subs.slice(0, 15).map((t) => (t as { name?: string }).name || "?")
        : [];
      return `Type hierarchy at ${where}:\nSupertypes: ${supList.join(", ") || "none"}\nSubtypes: ${subList.join(", ") || "none"}`;
    }
    if (input.action === "folding_ranges") {
      const ranges = (await queryUntilReady(client, "textDocument/foldingRange", {
        textDocument: { uri },
      })) as Array<{ startLine?: number; endLine?: number; kind?: string }> | null;
      if (!Array.isArray(ranges) || !ranges.length) return `No folding ranges in ${clean}`;
      return ranges
        .slice(0, 40)
        .map(
          (r) =>
            `L${(r.startLine ?? 0) + 1}–L${(r.endLine ?? 0) + 1}${r.kind ? ` (${r.kind})` : ""}`,
        )
        .join("\n");
    }
    if (input.action === "inlay_hints") {
      const hints = (await queryUntilReady(client, "textDocument/inlayHint", {
        textDocument: { uri },
        range: {
          start: { line: Math.max(0, position.line - 20), character: 0 },
          end: { line: position.line + 40, character: 200 },
        },
      })) as Array<{ position?: { line?: number }; label?: unknown }> | null;
      if (!Array.isArray(hints) || !hints.length) return `No inlay hints near ${where}`;
      return hints
        .slice(0, 40)
        .map(
          (h) =>
            `L${(h.position?.line ?? 0) + 1}: ${typeof h.label === "string" ? h.label : JSON.stringify(h.label)}`,
        )
        .join("\n");
    }
    const edit = await queryUntilReady(client, "textDocument/rename", { ...tdp, newName: next });
    const edits = workspaceEditToEdits(root, edit);
    if (!edits.size) return `No renameable symbol at ${where}`;
    return applyOrPreview(next, root, edits, input.apply !== false);
  });
}

function runTsTool(
  input: LspInput,
  root: string,
  abs: string,
  clean: string,
  next: string,
): string {
  const text = readFileSync(abs, "utf8");
  const pos = posFromLineCol(text, Number(input.line || 1), Number(input.column || 1));
  const where = `${clean}:${input.line}:${input.column}`;
  if (input.action === "rename_symbol") {
    const edits = tsRenamePlan(root, abs, pos, next);
    if (!edits.size) return `No renameable symbol at ${where}`;
    return applyOrPreview(next, root, edits, input.apply !== false);
  }
  if (input.action === "find_references") {
    return referenceList(root, where, tsReferenceSites(root, abs, pos));
  }
  const svc = makeTsService(root, abs, false);
  if (input.action === "document_symbols") {
    const tree = svc.getNavigationTree(abs);
    const out: string[] = [];
    const visit = (node: tsTypes.NavigationTree, depth = 0) => {
      if (out.length >= 60) return;
      if (node.text && node.text !== "<global>" && node.spans[0]) {
        const line =
          ts.getLineAndCharacterOfPosition(
            svc.getProgram()!.getSourceFile(abs)!,
            node.spans[0].start,
          ).line + 1;
        out.push(`${"  ".repeat(Math.min(depth, 3))}${node.text} (${node.kind}, line ${line})`);
      }
      for (const ch of node.childItems ?? []) visit(ch, depth + 1);
    };
    visit(tree);
    return out.length ? out.join("\n") : `No document symbols in ${clean}`;
  }
  if (input.action === "workspace_symbols") {
    const q = String(input.newName || "").trim();
    const wsSvc = makeTsService(root, abs, true);
    const items = wsSvc.getNavigateToItems(q || "a", 40);
    if (!items.length) return `No workspace symbols matching "${q}"`;
    return items
      .map((it) => `${it.name} (${it.kind}) — ${formatLoc(root, it.fileName, it.textSpan)}`)
      .join("\n");
  }
  if (input.action === "folding_ranges") {
    const sf = svc.getProgram()!.getSourceFile(abs)!;
    const spans = svc.getOutliningSpans(abs);
    if (!spans.length) return `No folding ranges in ${clean}`;
    return spans
      .slice(0, 40)
      .map((sp) => {
        const s = ts.getLineAndCharacterOfPosition(sf, sp.textSpan.start).line + 1;
        const e =
          ts.getLineAndCharacterOfPosition(sf, sp.textSpan.start + sp.textSpan.length).line + 1;
        return `L${s}–L${e} (${sp.kind})`;
      })
      .join("\n");
  }
  if (input.action === "inlay_hints") {
    const sf = svc.getProgram()!.getSourceFile(abs)!;
    const startPos = ts.getPositionOfLineAndCharacter(
      sf,
      Math.max(0, Number(input.line || 1) - 21),
      0,
    );
    const endLine = Math.min(sf.getLineStarts().length - 1, Number(input.line || 1) + 40);
    const endPos = ts.getPositionOfLineAndCharacter(sf, endLine, 0);
    const hints = svc.provideInlayHints(
      abs,
      { start: startPos, length: Math.max(1, endPos - startPos) },
      {},
    );
    if (!hints.length) return `No inlay hints near ${where}`;
    return hints
      .slice(0, 40)
      .map((h) => `L${ts.getLineAndCharacterOfPosition(sf, h.position).line + 1}: ${h.text}`)
      .join("\n");
  }
  if (input.action === "call_hierarchy") {
    const refs = tsReferenceSites(root, abs, pos);
    return `Call hierarchy (references) at ${where}:\n${referenceList(root, where, refs)}`;
  }
  if (input.action === "type_hierarchy") {
    const info = svc.getQuickInfoAtPosition(abs, pos);
    return info
      ? `Type info at ${where}:\n${ts.displayPartsToString(info.displayParts)}`
      : `No type hierarchy at ${where}`;
  }
  if (input.action === "hover") {
    const info = svc.getQuickInfoAtPosition(abs, pos);
    if (!info) return `No type/symbol info at ${where}`;
    const sig = ts.displayPartsToString(info.displayParts);
    const docs = ts.displayPartsToString(info.documentation);
    return docs ? `${sig}\n\n${docs}` : sig;
  }
  const defs = svc.getDefinitionAtPosition(abs, pos) || [];
  if (!defs.length) return `No definition found at ${where}`;
  return defs
    .slice(0, 12)
    .map((d) => formatLoc(root, d.fileName, d.textSpan))
    .join("\n");
}

/** Code intelligence inside the locked repo: TypeScript in-process, Python and Rust through their language servers. */
export async function runLspTool(input: LspInput, root = lockedRepo().path): Promise<string> {
  const absRoot = resolve(root);
  const loc = resolveLockedPath(input.path, absRoot);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  if (!existsSync(loc.abs)) return `File not found: ${loc.clean}`;
  const actions: LspAction[] = [
    "hover",
    "go_to_definition",
    "rename_symbol",
    "code_actions",
    "find_references",
    "document_symbols",
    "workspace_symbols",
    "call_hierarchy",
    "type_hierarchy",
    "folding_ranges",
    "inlay_hints",
  ];
  if (!actions.includes(input.action)) return `Unknown LSP action: ${String(input.action)}`;
  const next = String(input.newName || "").trim();
  if (input.action === "rename_symbol" && !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(next)) {
    return "Rejected: invalid newName identifier.";
  }
  const ext = extname(loc.abs).toLowerCase();
  if (input.action === "code_actions") {
    if (TS_EXTS.includes(ext)) return runCodeActions(input, absRoot, loc.abs, loc.clean);
    const server = SERVERS[ext];
    if (server) return runServerTool(input, absRoot, loc.abs, loc.clean, server, next);
    return `No code actions for ${ext || "this file type"}: ${loc.clean}`;
  }
  if (TS_EXTS.includes(ext)) return runTsTool(input, absRoot, loc.abs, loc.clean, next);
  const server = SERVERS[ext];
  if (server) return runServerTool(input, absRoot, loc.abs, loc.clean, server, next);
  return `No code intelligence for ${ext || "this file type"}: ${loc.clean}`;
}
