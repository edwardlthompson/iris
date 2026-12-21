/**
 * Multi-bot Group Chat & Living Pages sheets (B-031, B-032).
 */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const GROUP_MODES = [
  { id: "mention", label: "@mention" },
  { id: "round_robin", label: "Round-robin" },
  { id: "debate", label: "Debate" },
  { id: "consensus", label: "Consensus" },
];

export function renderGroupsSheetHtml({ groups = [], bots = [], activeGroupId = "", messages = [], mode = "mention" }) {
  const groupOpts = groups
    .map((g) => `<option value="${esc(g.id)}"${g.id === activeGroupId ? " selected" : ""}>${esc(g.name)} (${(g.botIds || []).length})</option>`)
    .join("");
  const botChecks = bots
    .map(
      (b) =>
        `<label class="btSkillChip"><input type="checkbox" data-grp-bot="${esc(b.id)}"> ${esc(b.name)}</label>`,
    )
    .join("");
  const modeOpts = GROUP_MODES.map(
    (m) => `<option value="${m.id}"${m.id === mode ? " selected" : ""}>${esc(m.label)}</option>`,
  ).join("");
  const msgRows = messages.length
    ? messages
        .map(
          (m) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:4px 0"><b>${esc(m.sender || m.role || "Bot")}:</b> ${esc(m.text || "")}</div>`,
        )
        .join("")
    : `<p class="hint">No group messages yet. Send a message with @BotName or choose Round-robin / Debate.</p>`;
  return (
    `<h3>👥 Bot Groups &amp; Rooms</h3>` +
    (groups.length
      ? `<div style="display:flex;gap:6px;margin:6px 0"><select id="grpPick" class="uxInput" style="flex:1">${groupOpts}</select>` +
        `<select id="grpMode" class="uxInput">${modeOpts}</select></div>` +
        `<div id="grpThread" style="max-height:220px;overflow:auto;margin:6px 0">${msgRows}</div>` +
        `<div style="display:flex;gap:6px;margin:6px 0"><input id="grpMsgIn" class="uxInput" placeholder="Message group (@BotName…)" style="flex:1">` +
        `<button type="button" class="opt" id="grpSendBtn">Send</button></div>`
      : `<p class="hint">Create your first multi-bot room below.</p>`) +
    `<details style="margin-top:8px"><summary class="hint" style="cursor:pointer">+ New Group Room</summary>` +
    `<input id="grpNewName" class="uxInput" placeholder="Group name (e.g. Research Team)" style="margin:6px 0">` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${botChecks}</div>` +
    `<button type="button" class="opt" id="grpCreateBtn">Create Group</button></details>` +
    `<button type="button" class="opt" id="grpCloseBtn" style="margin-top:8px">Close</button>`
  );
}

export function renderPagesSheetHtml({ pages = [], activePage = null }) {
  const list = pages.length
    ? pages
        .map(
          (p) =>
            `<button type="button" class="opt uxInlineBtn" data-page-open="${esc(p.slug || p)}">${esc(p.title || p.slug || p)}</button>`,
        )
        .join(" ")
    : `<span class="hint">No living pages yet.</span>`;
  return (
    `<h3>📓 Living Pages</h3>` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${list}</div>` +
    `<input id="pageSlugIn" class="uxInput" placeholder="Page slug (e.g. roadmap)" value="${esc(activePage?.slug || "")}" style="margin:6px 0">` +
    `<textarea id="pageBodyIn" class="uxInput" rows="10" style="font-family:monospace;font-size:12px" placeholder="# Page Title&#10;Write markdown content…">${esc(activePage?.content || "")}</textarea>` +
    `<div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="opt" id="pageSaveBtn">Save Page</button>` +
    `<button type="button" class="opt" id="pageCloseBtn">Close</button></div>`
  );
}
