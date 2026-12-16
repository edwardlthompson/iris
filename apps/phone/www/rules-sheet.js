import { openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { RULE_FILES, quickRulesProblem, rulesRequestMessage, rulesSaveMessage, ruleFile, savedLine } from "./rules-model.js";

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let sendMessage = null;
let current = RULE_FILES[0].key;

const root = () => document.getElementById("sheet");
const el = (sel) => root()?.querySelector(sel) ?? null;

function sheetHtml() {
  const tabs = RULE_FILES.map(
    (f) =>
      `<button type="button" class="opt uxInlineBtn" style="margin:0 6px 8px 0" data-rules="${esc(f.key)}" aria-pressed="${f.key === current}">${esc(f.label)}</button>`,
  ).join("");
  const hint = ruleFile(current)?.hint ?? "";
  return (
    `<h3>Repo rules</h3>` +
    `<p class="hint">Rules for this repo's edit tools, MCP calls and hooks. The agent cannot change these two files. A saved change applies from the next step.</p>` +
    `<div>${tabs}</div>` +
    `<p class="hint" id="rulesHint">${esc(hint)}</p>` +
    `<p class="hint" id="rulesPath" style="margin-top:0"></p>` +
    `<textarea id="rulesText" class="uxInput" rows="14" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" aria-label="Rules as JSON" style="box-sizing:border-box;width:100%;margin:0 0 8px;font-family:monospace"></textarea>` +
    `<button type="button" class="opt uxInlineBtn" style="margin:0 0 8px;width:100%" data-rules-save>Save rules</button>` +
    `<pre id="rulesOut" class="artifactCode" aria-live="polite" style="white-space:pre-wrap;overflow-wrap:anywhere">Loading…</pre>` +
    closeButtonHtml()
  );
}

function show(text) {
  const out = el("#rulesOut");
  if (out) out.textContent = text;
}

function markTab() {
  for (const button of root()?.querySelectorAll("[data-rules]") ?? []) {
    button.setAttribute("aria-pressed", String(button.getAttribute("data-rules") === current));
  }
  const hint = el("#rulesHint");
  if (hint) hint.textContent = ruleFile(current)?.hint ?? "";
}

function request(key) {
  current = key;
  markTab();
  const area = el("#rulesText");
  if (area) area.value = "";
  const path = el("#rulesPath");
  if (path) path.textContent = ruleFile(key)?.path ?? "";
  const message = rulesRequestMessage(key);
  if (message) sendMessage?.(message);
  show("Loading…");
}

function save() {
  const text = el("#rulesText")?.value ?? "";
  const problem = quickRulesProblem(text);
  if (problem) return show(problem);
  // Hooks run shell commands in the repo, so saving them asks once more.
  if (current === "hooks") {
    const sure = confirm("Save these hooks? They run shell commands in this repo before and after edits, and when a turn stops.");
    if (!sure) return;
  }
  const message = rulesSaveMessage(current, text);
  if (message) sendMessage?.(message);
  show("Saving…");
}

/** The socket hands each repo_rules_result and repo_rules_saved here. A reply for a tab that is no longer open is dropped. */
export function deliverRulesResult(msg) {
  if (msg?.type === "repo_rules_result") {
    if (msg.file !== current) return;
    if (msg.ok !== true) return show(`Could not read the rules: ${msg.error || "unknown error"}`);
    const area = el("#rulesText");
    if (area) area.value = String(msg.text ?? "");
    const path = el("#rulesPath");
    if (path) path.textContent = `${msg.path || ruleFile(current)?.path || ""}${msg.exists ? "" : " (not created yet; the default is shown)"}`;
    return show("Loaded.");
  }
  if (msg?.type === "repo_rules_saved") {
    if (msg.file !== current) return;
    show(savedLine(msg));
  }
}

/** Opens the Repo rules sheet. `send` posts a message to the host. */
export function showRulesSheet({ send } = {}) {
  sendMessage = send ?? null;
  current = RULE_FILES[0].key;
  openSheet(sheetHtml());
  for (const button of root()?.querySelectorAll("[data-rules]") ?? []) {
    button.addEventListener("click", () => request(String(button.getAttribute("data-rules"))));
  }
  el("[data-rules-save]")?.addEventListener("click", save);
  request(current);
}
