import { openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import {
  TOOL_ACTIONS,
  astKey,
  buildToolQueryMessage,
  isAstPreviewText,
  needsConfirm,
  validateToolQuery,
} from "./tools-model.js";

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const FIELD = "box-sizing:border-box;width:100%;margin:0 0 8px";

const LABELS = {
  notebook_read: "Notebook: read cells",
  notebook_edit_cell: "Notebook: edit a cell",
  notebook_add_cell: "Notebook: add a cell",
  notebook_delete_cell: "Notebook: delete a cell",
  semantic_search: "Semantic search",
  repo_map: "Repo map",
  ast_preview: "Rename calls: preview",
  ast_apply: "Rename calls: apply",
  doc_inspect: "Inspect a document",
  image_diff: "Compare two images",
};

// Which form fields each action uses. The others are hidden so the form stays short on a phone.
const FIELDS = {
  notebook_read: ["path"],
  notebook_edit_cell: ["path", "cell", "source"],
  notebook_add_cell: ["path", "cell", "cellType", "source"],
  notebook_delete_cell: ["path", "cell"],
  semantic_search: ["query"],
  repo_map: [],
  ast_preview: ["path", "callee", "replacement"],
  ast_apply: ["path", "callee", "replacement"],
  doc_inspect: ["path"],
  image_diff: ["path", "comparePath"],
};

const FIELD_IDS = {
  path: "toolPath",
  comparePath: "toolComparePath",
  cell: "toolCell",
  cellType: "toolCellType",
  query: "toolQuery",
  callee: "toolCallee",
  replacement: "toolReplacement",
  source: "toolSource",
};

let sendMessage = null;
let pendingPreviewKey = null;
let armedKey = null;

const root = () => document.getElementById("sheet");
const el = (sel) => root()?.querySelector(sel) ?? null;

function sheetHtml() {
  const options = TOOL_ACTIONS.map((a) => `<option value="${a}">${esc(LABELS[a])}</option>`).join("");
  return (
    `<h3>Repo tools</h3>` +
    `<p class="hint">Notebook cells, semantic search, the repo map, a call rename in TypeScript or JavaScript, and document or image inspection, ` +
    `all inside the repo. A notebook change and a rename write files: a rename is previewed first and applies only to that preview, ` +
    `and a deleted cell asks you to confirm.</p>` +
    `<select id="toolAction" class="uxInput" style="${FIELD}" aria-label="Action">${options}</select>` +
    `<input id="toolPath" class="uxInput" style="${FIELD}" placeholder="path inside the repo" aria-label="Path" autocapitalize="off" spellcheck="false">` +
    `<input id="toolComparePath" class="uxInput" style="${FIELD}" placeholder="second image path" aria-label="Second image" autocapitalize="off" spellcheck="false">` +
    `<input id="toolCell" class="uxInput" style="${FIELD}" inputmode="numeric" placeholder="cell number" aria-label="Cell number">` +
    `<select id="toolCellType" class="uxInput" style="${FIELD}" aria-label="Cell type">` +
    `<option value="code">Code cell</option><option value="markdown">Markdown cell</option></select>` +
    `<input id="toolQuery" class="uxInput" style="${FIELD}" placeholder="what to find, in words" aria-label="Search query">` +
    `<input id="toolCallee" class="uxInput" style="${FIELD}" placeholder="call to rename, such as console.log" aria-label="Call to rename" autocapitalize="off" spellcheck="false">` +
    `<input id="toolReplacement" class="uxInput" style="${FIELD}" placeholder="new name, such as logger.info" aria-label="New name" autocapitalize="off" spellcheck="false">` +
    `<textarea id="toolSource" class="uxInput" style="${FIELD}" rows="5" placeholder="cell source" aria-label="Cell source"></textarea>` +
    `<div style="display:flex;gap:6px;margin-bottom:8px">` +
    `<button type="button" class="opt uxInlineBtn" style="margin:0;flex:1" data-tool="run">Run</button>` +
    `<button type="button" class="opt uxInlineBtn" style="margin:0;flex:1;opacity:.45" data-tool="apply" disabled>Apply rename</button>` +
    `</div>` +
    `<pre id="toolOut" class="artifactCode" style="max-height:240px;white-space:pre-wrap;overflow-wrap:anywhere" aria-live="polite">${esc("Pick an action.")}</pre>` +
    closeButtonHtml()
  );
}

function show(text) {
  const out = el("#toolOut");
  if (out) out.textContent = text;
}

function setApply(on) {
  const button = el('[data-tool="apply"]');
  if (!button) return;
  button.disabled = !on;
  button.style.opacity = on ? "" : ".45";
}

function showFieldsFor(action) {
  const wanted = new Set(FIELDS[action] ?? []);
  for (const [key, id] of Object.entries(FIELD_IDS)) {
    const node = el(`#${id}`);
    if (node) node.style.display = wanted.has(key) ? "" : "none";
  }
}

function currentInput() {
  const value = (id) => el(`#${id}`)?.value ?? "";
  return {
    action: value("toolAction"),
    path: value("toolPath"),
    comparePath: value("toolComparePath"),
    cellIndex: value("toolCell"),
    cellType: value("toolCellType"),
    query: value("toolQuery"),
    callee: value("toolCallee"),
    replacement: value("toolReplacement"),
    source: value("toolSource"),
  };
}

/** Apply is on only while the fields still match the preview the host last answered. */
function refreshApply() {
  const checked = validateToolQuery({ ...currentInput(), action: "ast_apply" });
  setApply(Boolean(checked.ok && armedKey !== null && astKey(checked.query) === armedKey));
}

function run() {
  const checked = validateToolQuery(currentInput());
  if (!checked.ok) {
    pendingPreviewKey = null;
    return show(checked.error);
  }
  const { query } = checked;
  if (needsConfirm(query.action)) {
    const sure = confirm(`Delete cell ${query.cellIndex} from ${query.path}? The notebook file is rewritten at once.`);
    if (!sure) return;
  }
  pendingPreviewKey = query.action === "ast_preview" ? astKey(query) : null;
  sendMessage?.(buildToolQueryMessage(query));
  show("Working…");
}

function apply() {
  const checked = validateToolQuery({ ...currentInput(), action: "ast_apply" });
  if (!checked.ok || armedKey === null || astKey(checked.query) !== armedKey) return;
  sendMessage?.(buildToolQueryMessage(checked.query));
  armedKey = null;
  setApply(false);
  show("Working…");
}

/** The socket hands each tool_query_result here. The reply shows in the open sheet, and a preview arms Apply. */
export function deliverToolResult(msg) {
  const text = String(msg?.text ?? "");
  show(text);
  if (pendingPreviewKey !== null) {
    if (isAstPreviewText(text)) armedKey = pendingPreviewKey;
    pendingPreviewKey = null;
    refreshApply();
  }
}

/** Opens the repo tools sheet. `send` posts a message to the host. */
export function showToolsSheet({ send } = {}) {
  sendMessage = send ?? null;
  pendingPreviewKey = null;
  armedKey = null;
  openSheet(sheetHtml());
  showFieldsFor(TOOL_ACTIONS[0]);
  setApply(false);
  el("#toolAction")?.addEventListener("change", () => {
    showFieldsFor(currentInput().action);
    armedKey = null;
    refreshApply();
  });
  for (const id of ["toolPath", "toolCallee", "toolReplacement"]) {
    el(`#${id}`)?.addEventListener("input", refreshApply);
  }
  el('[data-tool="run"]')?.addEventListener("click", run);
  el('[data-tool="apply"]')?.addEventListener("click", apply);
}
