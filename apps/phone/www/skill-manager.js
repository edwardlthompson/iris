/**
 * Full Skill Manager UI (S-006, S-008, S-011, S-012, S-013).
 * Uses explicit bordered card styles (never .setGuide, which remote-a.css hides in #sheet).
 */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function renderSkillManagerHtml({ skills = [], query = "", editing = null, statusNote = "" } = {}) {
  const q = String(query || "").trim().toLowerCase();
  if (editing) {
    return (
      `<h3>${editing.isNew ? "➕ New Skill" : `✏️ Edit Skill: ${esc(editing.name)}`}</h3>` +
      (statusNote ? `<div class="hint" style="margin:6px 0">${esc(statusNote)}</div>` : "") +
      `<label style="display:block;margin:6px 0">Slug / Name<input id="smNameIn" class="uxInput" style="display:block;width:100%;box-sizing:border-box;margin-top:4px" value="${esc(editing.name || "")}" placeholder="e.g. deploy-check"${editing.isNew ? "" : " readonly"}></label>` +
      `<label style="display:block;margin:6px 0">Description<input id="smDescIn" class="uxInput" style="display:block;width:100%;box-sizing:border-box;margin-top:4px" value="${esc(editing.description || "")}" placeholder="WHEN trigger description…"></label>` +
      `<label style="display:block;margin:6px 0">SKILL.md Instructions<textarea id="smBodyIn" class="uxInput" rows="12" style="display:block;width:100%;box-sizing:border-box;margin-top:4px;font-family:monospace;font-size:12px">${esc(editing.content || "")}</textarea></label>` +
      `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">` +
      `<button type="button" class="opt" id="smSaveBtn">💾 Save Skill</button>` +
      (!editing.isNew ? `<button type="button" class="opt" id="smScanBtn">🛡 Security Scan</button>` : "") +
      (!editing.isNew ? `<button type="button" class="opt" id="smDepsBtn">🔧 Check Deps</button>` : "") +
      (!editing.isNew ? `<button type="button" class="opt" id="smExportBtn">⬇ Export</button>` : "") +
      (!editing.isNew ? `<button type="button" class="opt" id="smDelBtn">🗑 Delete</button>` : "") +
      `<button type="button" class="opt" id="smBackBtn">← Back</button></div>`
    );
  }
  const filtered = skills.filter(
    (s) => !q || `${s.name} ${s.description} ${s.source || ""}`.toLowerCase().includes(q),
  );
  const rows = filtered
    .map((s) => {
      const src = s.source || "global";
      const shadowTag = s.shadows?.length ? ` <small style="color:#fbbf24">[shadows ${s.shadows.length}]</small>` : "";
      const disTag = s.disabled ? ` <small style="color:#f87171">[disabled]</small>` : "";
      return (
        `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
        `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">` +
        `<span><b>${esc(s.name)}</b> <small>[${esc(src)}]</small>${shadowTag}${disTag}</span>` +
        `<span style="display:flex;gap:4px">` +
        `<button type="button" class="smBtn" data-sm-edit="${esc(s.name)}">Edit</button>` +
        `<button type="button" class="smBtn" data-sm-toggle="${esc(s.name)}" data-sm-dis="${s.disabled ? "0" : "1"}">${s.disabled ? "Enable" : "Disable"}</button>` +
        `</span></div>` +
        `<div class="hint" style="margin-top:4px">${esc(String(s.description || "").slice(0, 160))}</div>` +
        `</div>`
      );
    })
    .join("");
  return (
    `<h3>🧰 Skill Manager (${filtered.length}/${skills.length})</h3>` +
    (statusNote ? `<div class="hint" style="margin:6px 0">${esc(statusNote)}</div>` : "") +
    `<div style="display:flex;gap:6px;margin:6px 0;flex-wrap:wrap">` +
    `<input id="smSearchIn" class="uxInput" placeholder="Search skills…" value="${esc(query)}" style="flex:1;min-width:140px">` +
    `<button type="button" class="opt" id="smNewBtn">+ New</button>` +
    `<button type="button" class="opt" id="smImportBtn">⬆ Import</button></div>` +
    `<div id="smList" style="max-height:55vh;overflow:auto">${rows || `<p class="hint">No matching skills.</p>`}</div>` +
    `<button type="button" class="opt" id="smCloseBtn" style="margin-top:8px">Close</button>`
  );
}
