/**
 * Honest UI-handoff controls for the Replit Free Mode leg in Settings → Agents → Legs.
 * Replit Free Mode has no public API, CLI, SDK, or ACP headless endpoint.
 */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function validateReplitUrlClient(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const h = parsed.hostname.toLowerCase();
    const ok =
      h === "replit.com" ||
      h.endsWith(".replit.com") ||
      h.endsWith(".replit.app") ||
      h.endsWith(".replit.dev");
    return ok ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function replitHandoffHtml(replit = null, error = "") {
  const mode = replit?.state?.mode === "power" || replit?.state?.mode === "max" ? replit.state.mode : "free";
  const url = replit?.state?.workspaceUrl || "";
  const launchUrl = validateReplitUrlClient(replit?.launchUrl || url) || "https://replit.com";
  const cooldown = replit?.cooldownActive
    ? ` · Cooldown active (${Math.ceil((replit.cooldownRemainingMs || 0) / 60_000)}m left)`
    : "";
  const opt = (val, label) => `<option value="${val}"${mode === val ? " selected" : ""}>${label}</option>`;
  return (
    `<div class="replitHandoff" data-replit-panel style="margin:6px 0 8px 18px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(125,145,235,0.2);display:flex;flex-direction:column;gap:6px">` +
    `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px">` +
    `<span class="tag">UI handoff only</span>` +
    `<span class="hint">No headless API/CLI${esc(cooldown)}</span>` +
    `</div>` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">` +
    `<select id="replitModeSel" aria-label="Replit mode" style="padding:6px 8px;border-radius:8px;background:var(--panel,#111827);color:inherit;border:1px solid rgba(255,255,255,0.16);font-size:12px">` +
    opt("free", "Free") +
    opt("power", "Power") +
    opt("max", "Max") +
    `</select>` +
    `<input id="replitUrlInp" type="url" value="${esc(url)}" placeholder="https://replit.com/@user/app" aria-label="Replit workspace URL" style="flex:1;min-width:170px;padding:6px 8px;border-radius:8px;background:var(--panel,#111827);color:inherit;border:1px solid rgba(255,255,255,0.16);font-size:12px">` +
    `<button type="button" class="legAct connect" data-replit-save="1">Save</button>` +
    `<a class="legAct" data-replit-open="1" href="${esc(launchUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-flex;align-items:center;justify-content:center">Open</a>` +
    `</div>` +
    (error ? `<div class="hint" data-replit-err style="color:#f87171">${esc(error)}</div>` : `<div class="hint" data-replit-err hidden></div>`) +
    `</div>`
  );
}
