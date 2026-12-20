/** Interactive Mobile SSH/Shell tab + Connection Doctor + Custom Mode Builder UI helpers. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showMobileShellSheet({ output = "", onSend, onRefresh } = {}) {
  const keys = [
    ["Ctrl+C", "\u0003"],
    ["Tab", "\t"],
    ["Esc", "\u001b"],
    ["↑", "\u001b[A"],
    ["↓", "\u001b[B"],
  ];
  openSheet(
    `<h3>Mobile Shell / SSH</h3>` +
      `<pre id="mobShellOut" class="artifactCode" style="min-height:160px;max-height:40vh">${esc(output || "Ready.")}</pre>` +
      `<div class="followUpRow">${keys.map(([lbl, seq]) => `<button type="button" class="followChip" data-key="${esc(seq)}">${esc(lbl)}</button>`).join("")}</div>` +
      `<div class="uxRow" style="gap:6px;margin-top:8px">` +
      `<input id="mobShellCmd" class="uxInput" placeholder="Enter shell command…" aria-label="Shell command">` +
      `<button type="button" class="opt uxInlineBtn" id="mobShellRun">Run</button>` +
      `<button type="button" class="opt uxInlineBtn" id="mobShellRef">↻</button>` +
      `</div>` +
      closeButtonHtml(),
  );
  const body = document.getElementById("sheet");
  if (!body) return;
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelector("#mobShellRef")?.addEventListener("click", () => onRefresh?.());
  body.querySelector("#mobShellRun")?.addEventListener("click", () => {
    const val = body.querySelector("#mobShellCmd")?.value || "";
    if (val) onSend?.(`${val}\n`);
  });
  body.querySelectorAll("[data-key]").forEach((b) =>
    b.addEventListener("click", () => onSend?.(b.getAttribute("data-key") || "")),
  );
}

export function showCustomModeBuilderSheet(modes = [], { onSave } = {}) {
  const existing = modes.map((m) => `<div class="setGuide"><b>${esc(m.name)}</b> <small>${esc(m.allowedTools.join(", "))}</small></div>`).join("");
  openSheet(
    `<h3>Custom Code Modes</h3>${existing}` +
      `<input id="cmName" class="uxInput" placeholder="Mode name (e.g. Security Auditor)">` +
      `<textarea id="cmPrompt" class="uxInput" rows="3" placeholder="System instructions…" style="margin-top:6px"></textarea>` +
      `<input id="cmTools" class="uxInput" placeholder="Allowed tools (comma-separated, e.g. read_file,grep_search)" style="margin-top:6px">` +
      `<button type="button" class="opt" id="cmSave" style="margin-top:8px">Save Mode</button>` +
      closeButtonHtml(),
  );
  const body = document.getElementById("sheet");
  if (!body) return;
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelector("#cmSave")?.addEventListener("click", () => {
    const name = body.querySelector("#cmName")?.value?.trim();
    if (!name) return;
    onSave?.({
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name,
      systemPrompt: body.querySelector("#cmPrompt")?.value || "",
      allowedTools: (body.querySelector("#cmTools")?.value || "read_file,grep_search").split(",").map((s) => s.trim()).filter(Boolean),
    });
    closeSheet();
  });
}
