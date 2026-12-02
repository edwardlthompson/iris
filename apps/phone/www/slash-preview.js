// The slash preview (Sprint 38, row 79): while the text box starts with a command, a card above it says what the
// command does. The host sends each command with its description (slash_commands); the phone only reads them.
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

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
  const hit = slashPreview(text, commands);
  el.hidden = !hit;
  el.innerHTML = hit
    ? `<b>/${esc(hit.name)}</b> ${esc(hit.description || "No description in this command's file.")}`
    : "";
}
