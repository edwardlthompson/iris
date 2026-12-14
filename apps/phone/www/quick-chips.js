/** Test & CI failure fix cards: the failure summary, and the card the chat shows for it (P5). */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const FAIL_RE = /(?:^\s*FAIL\s+\S+|AssertionError:|error TS\d+:|ELIFECYCLE|exit(?:ed with code)?\s+[1-9]\d*)/m;

/** Extract a concise failure snippet when tool/test output contains a test, lint, or typecheck failure. */
export function extractFailureSummary(text) {
  const raw = String(text || "").trim();
  if (!raw || !FAIL_RE.test(raw)) return null;
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const idx = lines.findIndex((l) => FAIL_RE.test(l));
  const slice = lines.slice(Math.max(0, idx - 1), idx + 6).join("\n").slice(0, 600);
  const headline = (lines[idx] || lines[0] || "Check failed").trim().slice(0, 90);
  return { headline, trace: slice };
}

export function failureCardHtml(failure) {
  if (!failure) return "";
  const encoded = encodeURIComponent(failure.trace);
  return (
    `<div class="uxFailCard">` +
    `<div class="uxFailInfo"><b>Failing check</b><span>${esc(failure.headline)}</span></div>` +
    `<button type="button" class="uxFailBtn" data-fix-failure="${esc(encoded)}">Fix failing test</button>` +
    `</div>`
  );
}
