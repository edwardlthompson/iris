/**
 * Meeting recorder & action-item notes sheet (B-030).
 * Captures speaker transcript notes and dispatches meeting_summarize to the host.
 */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function renderMeetingSheetHtml({ title = "Meeting Notes", transcript = "", markdown = "" } = {}) {
  return (
    `<h3>📝 Meeting Notes &amp; Action Items</h3>` +
    `<input id="mtgTitleIn" class="uxInput" value="${esc(title)}" placeholder="Meeting title" style="margin:6px 0">` +
    `<textarea id="mtgTransIn" class="uxInput" rows="7" placeholder="Alice: We will send the Q4 report by Friday.&#10;Bob: Todo - fix CI test flake before Monday.">${esc(transcript)}</textarea>` +
    `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">` +
    `<button type="button" class="opt" id="mtgRecBtn">🎙 Live Dictate</button>` +
    `<button type="button" class="opt" id="mtgSumBtn">✨ Summarize &amp; Actions</button>` +
    `<button type="button" class="opt" id="mtgCloseBtn">Close</button></div>` +
    (markdown
      ? `<pre style="white-space:pre-wrap;font-size:12px;max-height:35vh;overflow:auto;border:1px solid var(--border,#334);border-radius:8px;padding:8px">${esc(markdown)}</pre>`
      : "")
  );
}
