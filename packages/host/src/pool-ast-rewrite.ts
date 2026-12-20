import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, resolve } from "node:path";
import type tsType from "typescript";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { runPostEditDiagnostics } from "./pool-diagnostics.js";

const ts = createRequire(import.meta.url)("typescript") as typeof tsType;

const IDENT_PATH = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;
const JS_EXTS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);

function scriptKind(absPath: string): tsType.ScriptKind {
  switch (extname(absPath).toLowerCase()) {
    case ".tsx":
      return ts.ScriptKind.TSX;
    case ".jsx":
      return ts.ScriptKind.JSX;
    case ".js":
    case ".mjs":
    case ".cjs":
      return ts.ScriptKind.JS;
    default:
      return ts.ScriptKind.TS;
  }
}

export type CalleeRewrite = { count: number; text: string };

/**
 * Renames the callee of every call to `callee` in one file, by syntax tree rather than by text.
 * Strings, comments, property names and other calls keep their text.
 */
export function rewriteCallees(
  source: string,
  fileName: string,
  callee: string,
  replacement: string,
): CalleeRewrite {
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(fileName),
  );
  const spans: Array<{ start: number; end: number }> = [];
  const visit = (node: tsType.Node): void => {
    if (ts.isCallExpression(node) && node.expression.getText(sf) === callee) {
      spans.push({ start: node.expression.getStart(sf), end: node.expression.getEnd() });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  // Later spans first, so an earlier span's offsets stay valid (nested calls included).
  let text = source;
  for (const span of spans.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, span.start) + replacement + text.slice(span.end);
  }
  return { count: spans.length, text };
}

/** Whether an identifier is the name a declaration or an import introduces. Methods and properties do not count. */
function bindsName(id: tsType.Identifier): boolean {
  const p = id.parent as (tsType.Node & { name?: tsType.Node }) | undefined;
  if (!p || p.name !== id) return false;
  return (
    ts.isFunctionDeclaration(p) ||
    ts.isFunctionExpression(p) ||
    ts.isClassDeclaration(p) ||
    ts.isClassExpression(p) ||
    ts.isVariableDeclaration(p) ||
    ts.isParameter(p) ||
    ts.isBindingElement(p) ||
    ts.isEnumDeclaration(p) ||
    ts.isImportClause(p) ||
    ts.isImportSpecifier(p) ||
    ts.isNamespaceImport(p) ||
    ts.isImportEqualsDeclaration(p)
  );
}

/** True when the file declares or imports `name` as a binding. A call rewrite would leave that binding under the old name. */
export function declaresBinding(source: string, fileName: string, name: string): boolean {
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(fileName),
  );
  let found = false;
  const visit = (node: tsType.Node): void => {
    if (found) return;
    if (ts.isIdentifier(node) && node.text === name && bindsName(node)) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

export type AstRewriteInput = {
  path: string;
  callee: string;
  replacement: string;
  apply?: boolean;
};

/**
 * The structural rewrite tool. It previews the calls it would change, and writes them only when `apply` is true.
 * The callee and the replacement must be plain names, so the tool renames calls and cannot inject code.
 * It refuses a callee that the file declares or imports, since its calls would then point at an undefined name.
 */
export async function astRewriteTool(input: AstRewriteInput, root: string): Promise<string> {
  const absRoot = resolve(root);
  const loc = resolveLockedPath(input.path, absRoot);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  const callee = String(input.callee || "").trim();
  const replacement = String(input.replacement || "").trim();
  if (!IDENT_PATH.test(callee)) return "Rejected: callee must be a plain name such as console.log.";
  if (!IDENT_PATH.test(replacement)) {
    return "Rejected: replacement must be a plain name such as logger.info.";
  }
  if (!JS_EXTS.has(extname(loc.abs).toLowerCase())) {
    return `AST rewrite works on TypeScript and JavaScript files: ${loc.clean}`;
  }
  if (!existsSync(loc.abs)) return `File not found: ${loc.clean}`;

  const source = readFileSync(loc.abs, "utf8");
  const { count, text } = rewriteCallees(source, loc.clean, callee, replacement);
  if (!count) return `No call to ${callee} in ${loc.clean}.`;
  if (declaresBinding(source, loc.clean, callee)) {
    return `Rejected: ${callee} is declared or imported in this file. Renaming its calls alone would leave the binding under the old name, so the calls would point at an undefined name. Use lsp_symbol with rename_symbol, which renames the declaration and its references.`;
  }
  if (input.apply !== true) {
    return `Preview: ${count} call(s) to ${callee} in ${loc.clean} would become ${replacement}. Run again with apply true to write them.`;
  }
  writeFileSync(loc.abs, text, "utf8");
  const diag = await runPostEditDiagnostics(loc.clean, loc.abs, absRoot);
  return `Rewrote ${count} call(s) to ${replacement} in ${loc.clean}.${diag}`;
}
