import { existsSync } from "node:fs";
import { extname, resolve } from "node:path";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { hasDiagnosticsCheck, runPostEditDiagnostics } from "./pool-diagnostics.js";
import { runLspTool, type LspAction } from "./pool-lsp.js";
import { lockedRepo } from "./workspace-lock.js";

type Send = (payload: Record<string, unknown>) => void;

const ACTIONS: readonly LspAction[] = [
  "hover",
  "go_to_definition",
  "rename_symbol",
  "code_actions",
  "find_references",
];
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * `lsp_query` from the phone or desktop: one code-intelligence query inside the locked repo.
 * A rename or a code fix writes files only when `apply` is exactly true, so a request without it is a preview.
 * Returns true when the message was an lsp_query, so the control chain can stop there.
 */
export async function handleCodeIntelMessage(
  msg: { type: string } & Record<string, unknown>,
  send: Send,
  root = lockedRepo().path,
): Promise<boolean> {
  if (msg.type !== "lsp_query") return false;
  const text = await runQuery(msg, root);
  send({ type: "lsp_query_result", text });
  return true;
}

async function runQuery(msg: Record<string, unknown>, root: string): Promise<string> {
  if (msg.action === "diagnostics") return fileDiagnostics(msg, root);
  const action = ACTIONS.find((a) => a === msg.action);
  if (!action) return "Unknown code-intelligence action.";
  const path = typeof msg.path === "string" ? msg.path.trim() : "";
  if (!path) return "A file path is required.";
  const line = Number(msg.line);
  const column = Number(msg.column);
  if (!Number.isInteger(line) || line < 1 || !Number.isInteger(column) || column < 1) {
    return "Line and column must be whole numbers from 1.";
  }
  const newName = typeof msg.newName === "string" ? msg.newName.trim() : "";
  if (action === "rename_symbol" && !IDENTIFIER.test(newName)) return "Enter a valid new name.";
  if (action === "code_actions") {
    const index = msg.index === undefined ? 0 : Number(msg.index);
    if (!Number.isInteger(index) || index < 0) return "Enter a fix number from the list.";
    const expect = typeof msg.expect === "string" ? msg.expect : undefined;
    return runLspTool(
      { action, path, line, column, index, expect, apply: msg.apply === true },
      root,
    );
  }
  return runLspTool({ action, path, line, column, newName, apply: msg.apply === true }, root);
}

/** The same check that runs after an agent edit (syntax, bundle and TypeScript errors), for one file the owner picks. */
async function fileDiagnostics(msg: Record<string, unknown>, root: string): Promise<string> {
  const path = typeof msg.path === "string" ? msg.path.trim() : "";
  if (!path) return "A file path is required.";
  const absRoot = resolve(root);
  const loc = resolveLockedPath(path, absRoot);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  if (!existsSync(loc.abs)) return `File not found: ${loc.clean}`;
  if (!hasDiagnosticsCheck(loc.abs)) {
    return `No diagnostics check for ${extname(loc.abs).toLowerCase() || "this file type"}: ${loc.clean}`;
  }
  const found = (await runPostEditDiagnostics(loc.clean, loc.abs, absRoot)).trim();
  return found || `No diagnostics for ${loc.clean}`;
}
