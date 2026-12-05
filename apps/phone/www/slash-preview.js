// The slash preview (Sprint 38, row 79) + cross-leg slash translator (P4).
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const CLIENT_SLASH_HABITS = {
  clear: { action: "new_chat", description: "Start a fresh chat in this repository" },
  reset: { action: "new_chat", description: "Start a fresh chat in this repository" },
  diff: { action: "diff_review", description: "Open Diff Review & Checkpoint Time-Travel" },
  import: { action: "import_sheet", description: "Scan signed-in CLIs, rules, and MCP configs" },
  model: { action: "model_sheet", description: "Switch model or open the Model picker" },
};

/** Resolve client-side instant slash actions (/clear, /diff, /import, /model) before network send. */
export function resolveClientSlash(text, opts = {}) {
  const m = /^\/([a-z0-9][a-z0-9-]*)(?:\s+(.*))?$/i.exec(String(text ?? "").trim());
  if (!m) return null;
  const cmd = m[1].toLowerCase();
  const arg = (m[2] || "").trim();
  const entry =
    cmd === "branch"
      ? opts.canBranch
        ? { action: "branch_chat", description: "Branch this chat into a new one that starts from here" }
        : null
      : CLIENT_SLASH_HABITS[cmd];
  if (!entry) return null;
  return { name: cmd, action: entry.action, arg, description: entry.description };
}

/** The command the text names, with its description, or null when the text does not start with a known command. */
export function slashPreview(text, commands) {
  const m = /^\/([a-z0-9][a-z0-9-]*)(?:\s|$)/i.exec(String(text ?? ""));
  if (!m) return null;
  const name = m[1].toLowerCase();
  const hit = (commands || []).find((c) => c.name === name);
  return hit ? { name, description: hit.description || "" } : null;
}

/** Paints the card above the text box, or hides it. */
export function paintSlashPreview(el, text, commands) {
  if (!el) return;
  const hit = slashPreview(text, commands) || resolveClientSlash(text);
  el.hidden = !hit;
  el.innerHTML = hit
    ? `<b>/${esc(hit.name)}</b> ${esc(hit.description || "No description in this command's file.")}`
    : "";
}
