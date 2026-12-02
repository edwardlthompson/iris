// The command glossary (Sprint 38, row 80): a Settings sheet that lists every slash command with its meaning.
// The meaning is the command file's own description, which the host sends with the list (slash_commands).
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The sheet's HTML: one line per command, with its meaning. */
export function glossaryHtml(commands) {
  const rows = (commands || [])
    .map(
      (c) =>
        `<div class="setLine"><b>/${esc(c.name)}</b> ${esc(c.description || "No description in this command's file.")}</div>`,
    )
    .join("");
  return `<h3>Glossary</h3><div class="glossary">${rows || "<p class='hint'>No commands in this repo.</p>"}</div>${closeButtonHtml()}`;
}
