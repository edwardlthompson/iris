/** One-tap Workspace & Credential Importer sheet (P2): scans CLIs, repo rules, and MCP configs. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** What the importer does, in plain words, shown at the top of the sheet in every state. */
export const IMPORT_INTRO =
  "Import reads what this PC already has set up — signed-in agent CLIs, the repo's rule files, and MCP servers — " +
  "and saves a short summary into this repo's Iris memory, so every leg starts with the same context. " +
  "No API keys or tokens are copied.";

/**
 * The importer sheet. `state` is one of:
 *  - "loading": a scan is on its way
 *  - "offline": not paired, so nothing can be scanned yet
 *  - "syncing": Sync was tapped and the host is saving the summary
 *  - "ready": the scan below is current
 */
export function importSheetHtml(scan, { loading = false, offline = false, syncing = false, statusNote = "" } = {}) {
  const state = offline ? "offline" : loading || !scan ? "loading" : syncing ? "syncing" : "ready";
  const actions =
    `<div class="dkActions">` +
    `<button type="button" class="opt dkBtn primary" data-import-sync${state === "ready" ? "" : " disabled"}>` +
    `${state === "syncing" ? "Syncing…" : "Sync into Iris"}</button>` +
    `<button type="button" class="opt dkBtn" data-import-refresh${state === "loading" || state === "syncing" ? " disabled" : ""}>` +
    `${state === "loading" ? "Scanning…" : "Rescan"}</button>` +
    `</div>` +
    `<p class="hint"><b>Sync into Iris</b> saves the summary to repo memory. <b>Rescan</b> checks this PC again.</p>`;
  const head = `<h3>Import</h3><p class="hint">${esc(IMPORT_INTRO)}</p>`;
  const note = statusNote ? `<div class="uxNotice" role="status">${esc(statusNote)}</div>` : "";

  if (state === "offline") {
    return head + `<div class="uxNotice" role="status">Not connected to the computer yet. Pair, then tap Rescan.</div>` + actions + closeButtonHtml();
  }
  if (state === "loading") {
    return head + note + `<p class="hint" role="status">Scanning signed-in CLIs, rule files, and MCP configs on your host…</p>` + actions + closeButtonHtml();
  }

  const clis = (scan.clis || [])
    .map(
      (c) =>
        `<div class="uxSplitRow">` +
        `<span><span class="dot${c.ready ? " ok" : ""}"></span> <b>${esc(c.label)}</b></span>` +
        `<span class="uxBadge${c.ready ? " ok" : ""}">${esc(c.ready ? "Ready" : c.detail || "Setup")}</span>` +
        `</div>`,
    )
    .join("");

  const rules = (scan.rules || []).length
    ? scan.rules
        .map((r) => `<div class="uxSplitRow"><code>${esc(r.path)}</code><small>${Number(r.lines) || 0} lines</small></div>`)
        .join("")
    : `<div class="setLine">No rule files found in this repo yet.</div>`;

  const mcps = (scan.mcpServers || []).length
    ? scan.mcpServers.map((m) => `<span class="uxPill">${esc(m)}</span>`).join(" ")
    : `<span class="hint">No MCP servers configured in .cursor/mcp.json or .mcp.json.</span>`;

  return (
    head +
    note +
    actions +
    `<div class="uxSectionHead">Signed-in CLIs</div>` +
    `<p class="hint">Agent programs Iris can route to. Ready means signed in on this PC.</p>` +
    `<div class="setGuide">${clis || "<div class='setLine'>No CLIs scanned.</div>"}</div>` +
    `<div class="uxSectionHead">Project rules (${(scan.rules || []).length})</div>` +
    `<p class="hint">Rule files in the locked repo, such as AGENTS.md or .cursor/rules.</p>` +
    `<div class="setGuide">${rules}</div>` +
    `<div class="uxSectionHead">MCP servers (${(scan.mcpServers || []).length})</div>` +
    `<p class="hint">Tool servers the repo's agents can call.</p>` +
    `<div class="setGuide uxPillWrap">${mcps}</div>` +
    `<div class="uxSectionHead">Import Chat Sessions (Claude Code / ChatGPT / JSON)</div>` +
    `<p class="hint">Paste a Claude Code .jsonl, ChatGPT conversations.json, or JSON chat export to save it into Iris sessions.</p>` +
    `<textarea id="importSessionRaw" rows="3" placeholder="Paste .jsonl or JSON chat export…" style="width:100%;margin:6px 0;box-sizing:border-box"></textarea>` +
    `<div class="dkActions">` +
    `<button type="button" class="opt dkBtn" data-import-session>Import pasted session</button>` +
    `<button type="button" class="opt dkBtn" data-scan-sessions>Scan ~/.claude sessions</button>` +
    `</div>` +
    `<div id="importSessionList"></div>` +
    closeButtonHtml()
  );
}

export function showImportSheet(scan, { loading = false, offline = false, syncing = false, statusNote = "", onSync, onRefresh, onImportSession, onScanSessions } = {}) {
  openSheet(importSheetHtml(scan, { loading, offline, syncing, statusNote }));
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-import-sync],[data-import-refresh],[data-import-session],[data-scan-sessions],[data-close]");
    if (!t || t.disabled) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.hasAttribute("data-import-sync")) return onSync?.();
    if (t.hasAttribute("data-import-refresh")) return onRefresh?.();
    if (t.hasAttribute("data-import-session")) {
      const raw = sheet.querySelector("#importSessionRaw")?.value || "";
      return onImportSession?.(raw);
    }
    if (t.hasAttribute("data-scan-sessions")) return onScanSessions?.();
  };
}
