/** Pure model for the code-intelligence sheet: checks a query and builds the lsp_query message. No DOM here. */

export const CODE_INTEL_ACTIONS = [
  "hover",
  "go_to_definition",
  "rename_symbol",
  "code_actions",
  "find_references",
];
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function wholeNumber(value) {
  const n = typeof value === "number" ? value : Number(String(value ?? "").trim());
  return Number.isInteger(n) && n >= 1 ? n : 0;
}

/**
 * Checks one query typed into the sheet. Returns { ok: true, query } or { ok: false, error }.
 * `fix` is the fix number typed for code actions: blank lists the fixes (index 0), a number picks one.
 */
export function validateQuery({ action, path, line, column, newName, fix } = {}) {
  if (!CODE_INTEL_ACTIONS.includes(action)) return { ok: false, error: "Pick an action." };
  const file = String(path ?? "").trim();
  if (!file) return { ok: false, error: "Enter a file path inside the repo." };
  const lineNo = wholeNumber(line);
  const colNo = wholeNumber(column);
  if (!lineNo || !colNo) return { ok: false, error: "Line and column must be whole numbers from 1." };
  const name = String(newName ?? "").trim();
  if (action === "rename_symbol" && !IDENTIFIER.test(name)) {
    return { ok: false, error: "Enter a valid new name." };
  }
  const query = {
    action,
    path: file,
    line: lineNo,
    column: colNo,
    newName: action === "rename_symbol" ? name : "",
  };
  if (action === "code_actions") {
    const picked = String(fix ?? "").trim();
    if (!picked) {
      query.index = 0;
    } else {
      const n = wholeNumber(picked);
      if (!n) return { ok: false, error: "Enter the fix number from the list." };
      query.index = n;
    }
  }
  return { ok: true, query };
}

/** The lsp_query message. `apply` is true only when the owner has applied a previewed rename or fix. */
export function buildQueryMessage(query, { apply = false, expect } = {}) {
  const msg = {
    type: "lsp_query",
    action: query.action,
    path: query.path,
    line: query.line,
    column: query.column,
    apply: apply === true,
  };
  if (query.action === "rename_symbol") msg.newName = query.newName;
  if (query.action === "code_actions") {
    msg.index = query.index ?? 0;
    if (typeof expect === "string") msg.expect = expect;
  }
  return msg;
}

/** Check file needs only a path: the host runs the same syntax and type checks it runs after an edit. */
export function validateDiagnostics({ path } = {}) {
  const file = String(path ?? "").trim();
  if (!file) return { ok: false, error: "Enter a file path inside the repo." };
  return { ok: true, query: { action: "diagnostics", path: file } };
}

/** The lsp_query that asks the host for one file's diagnostics. */
export function buildDiagnosticsMessage(query) {
  return { type: "lsp_query", action: "diagnostics", path: query.path };
}

/** Identifies a query, so Apply is allowed only for the exact rename or fix that was previewed. */
export function previewKey(query) {
  return [query.action, query.path, query.line, query.column, query.newName ?? "", query.index ?? ""].join("|");
}

/** True when the host's answer is a preview, not a finished rename. */
export function isRenamePreview(text) {
  return /^Would rename to /.test(String(text ?? ""));
}

/** True when the host's answer previews a code fix, so Apply fix may be offered for it. */
export function isFixPreview(text) {
  return /^Would apply fix /.test(String(text ?? ""));
}

/** The fix title in a preview ("Would apply fix 2: <title>"), or "" when there is none. */
export function fixTitleFromPreview(text) {
  const m = /^Would apply fix \d+: ([^\n]*)/.exec(String(text ?? ""));
  return m ? m[1].trim() : "";
}
