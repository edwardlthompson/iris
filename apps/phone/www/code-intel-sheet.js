import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import {
  buildDiagnosticsMessage,
  buildQueryMessage,
  fixTitleFromPreview,
  isFixPreview,
  isRenamePreview,
  previewKey,
  validateDiagnostics,
  validateQuery,
} from "./code-intel-model.js";

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Inline sizes: the sheet's CSS does not size these fields, so each sets its own width.
const FIELD = "box-sizing:border-box;width:100%;margin:0 0 8px";
const HALF = "box-sizing:border-box;flex:1;min-width:0;margin:0 0 8px";

let onResult = null;

/** The socket hands each lsp_query_result here, and the open sheet shows it. */
export function deliverCodeIntelResult(msg) {
  onResult?.(String(msg?.text ?? ""));
}

/**
 * Opens the code-intelligence sheet. `send` posts a message to the host. Hover, definition, references and the code-action
 * list are read-only. A rename or a fix is previewed first, and Apply is enabled only for that same preview.
 */
export function showCodeIntelSheet({ send } = {}) {
  openSheet(
    `<h3>Code intelligence</h3>` +
      `<p class="hint">Hover, definition, references and rename inside the repo, for TypeScript, JavaScript, Python, Rust and Go. ` +
      `Check file runs the syntax and type checks that run after an edit, for the one file in the path. ` +
      `Code actions lists the quick fixes and auto-imports at a position. A rename or a fix shows a preview first, ` +
      `and it writes files only after you apply that same preview.</p>` +
      `<input id="ciPath" class="uxInput" style="${FIELD}" inputmode="url" placeholder="packages/host/src/pool-lsp.ts" aria-label="File path" autocapitalize="off" spellcheck="false">` +
      `<div style="display:flex;gap:6px">` +
      `<input id="ciLine" class="uxInput" style="${HALF}" inputmode="numeric" placeholder="line" aria-label="Line">` +
      `<input id="ciCol" class="uxInput" style="${HALF}" inputmode="numeric" placeholder="column" aria-label="Column">` +
      `</div>` +
      `<input id="ciName" class="uxInput" style="${FIELD}" placeholder="new name (rename only)" aria-label="New name" autocapitalize="off" spellcheck="false">` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0 0 8px" data-ci="diagnostics">Check file</button>` +
      `<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:8px">` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0" data-ci="hover">Hover</button>` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0" data-ci="go_to_definition">Definition</button>` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0" data-ci="find_references">References</button>` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0" data-ci="rename_preview">Preview rename</button>` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0;opacity:.45" data-ci="rename_apply" disabled>Apply rename</button>` +
      `</div>` +
      `<input id="ciFix" class="uxInput" style="${FIELD}" inputmode="numeric" placeholder="fix number (from Code actions)" aria-label="Fix number">` +
      `<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:8px">` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0" data-ci="code_actions">Code actions</button>` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0" data-ci="fix_preview">Preview fix</button>` +
      `<button type="button" class="opt uxInlineBtn" style="margin:0;opacity:.45" data-ci="fix_apply" disabled>Apply fix</button>` +
      `</div>` +
      `<pre id="ciOut" class="artifactCode" style="max-height:240px;white-space:pre-wrap;overflow-wrap:anywhere" aria-live="polite">${esc("Pick a file, a line, a column and an action.")}</pre>` +
      closeButtonHtml(),
  );
  // openSheet fills #sheet and returns nothing, so the sheet reads its own body back from the DOM.
  const body = document.getElementById("sheet");
  if (!body) return;
  const out = body.querySelector("#ciOut");
  const applyBtn = body.querySelector('[data-ci="rename_apply"]');
  const fixApplyBtn = body.querySelector('[data-ci="fix_apply"]');
  let lastSentKey = "";
  let previewedKey = null;
  let lastFixKey = "";
  let fixPreview = null; // { key, title } for the fix preview on screen, or null

  // A blank fix number reads as index 0 (the list). Rename ignores the fix field.
  const readQuery = (action, fix = body.querySelector("#ciFix").value) =>
    validateQuery({
      action,
      path: body.querySelector("#ciPath").value,
      line: body.querySelector("#ciLine").value,
      column: body.querySelector("#ciCol").value,
      newName: body.querySelector("#ciName").value,
      fix,
    });

  const setApply = (key) => {
    previewedKey = key;
    applyBtn.disabled = !key;
    applyBtn.style.opacity = key ? "" : "0.45";
  };

  const setFixApply = (preview) => {
    fixPreview = preview;
    fixApplyBtn.disabled = !preview;
    fixApplyBtn.style.opacity = preview ? "" : "0.45";
  };

  const run = (action, apply = false) => {
    const r = readQuery(action);
    if (!r.ok) {
      out.textContent = r.error;
      return;
    }
    lastSentKey = previewKey(r.query);
    out.textContent = apply ? "Applying the rename…" : "Working…";
    send?.(buildQueryMessage(r.query, { apply }));
  };

  const runFix = (apply) => {
    const r = readQuery("code_actions");
    if (!r.ok) {
      out.textContent = r.error;
      return;
    }
    if (r.query.index === 0) {
      out.textContent = "Enter a fix number from the list. Tap Code actions to see the list.";
      return;
    }
    const key = previewKey(r.query);
    if (!apply) {
      lastFixKey = key;
      out.textContent = "Working…";
      send?.(buildQueryMessage(r.query, { apply: false }));
      return;
    }
    if (!fixPreview || fixPreview.key !== key) {
      out.textContent = "Preview this fix first. The file, position or fix number changed.";
      return;
    }
    const title = fixPreview.title;
    setFixApply(null);
    out.textContent = "Applying the fix…";
    send?.(buildQueryMessage(r.query, { apply: true, expect: title }));
  };

  onResult = (text) => {
    out.textContent = text;
    // Each answer replaces the box, so only a preview that is still on screen keeps its Apply button.
    setApply(isRenamePreview(text) ? lastSentKey : null);
    const title = isFixPreview(text) ? fixTitleFromPreview(text) : "";
    setFixApply(title ? { key: lastFixKey, title } : null);
  };

  body.querySelector('[data-ci="diagnostics"]').addEventListener("click", () => {
    const r = validateDiagnostics({ path: body.querySelector("#ciPath").value });
    if (!r.ok) {
      out.textContent = r.error;
      return;
    }
    out.textContent = "Checking the file…";
    send?.(buildDiagnosticsMessage(r.query));
  });
  body.querySelector('[data-ci="hover"]').addEventListener("click", () => run("hover"));
  body.querySelector('[data-ci="go_to_definition"]').addEventListener("click", () => run("go_to_definition"));
  body.querySelector('[data-ci="find_references"]').addEventListener("click", () => run("find_references"));
  body.querySelector('[data-ci="rename_preview"]').addEventListener("click", () => run("rename_symbol", false));
  applyBtn.addEventListener("click", () => {
    const r = readQuery("rename_symbol");
    if (!r.ok) {
      out.textContent = r.error;
      return;
    }
    if (previewKey(r.query) !== previewedKey) {
      out.textContent = "Preview this rename first. The file, position or name changed.";
      return;
    }
    setApply(null);
    lastSentKey = previewKey(r.query);
    out.textContent = "Applying the rename…";
    send?.(buildQueryMessage(r.query, { apply: true }));
  });
  body.querySelector('[data-ci="code_actions"]').addEventListener("click", () => {
    const r = readQuery("code_actions", "");
    if (!r.ok) {
      out.textContent = r.error;
      return;
    }
    setFixApply(null);
    out.textContent = "Working…";
    send?.(buildQueryMessage(r.query, { apply: false }));
  });
  body.querySelector('[data-ci="fix_preview"]').addEventListener("click", () => runFix(false));
  fixApplyBtn.addEventListener("click", () => runFix(true));
  // Changing any field makes the last preview stale, so both Apply buttons stay off until the preview runs again.
  body.querySelectorAll("input").forEach((el) =>
    el.addEventListener("input", () => {
      setApply(null);
      setFixApply(null);
    }),
  );
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
}
