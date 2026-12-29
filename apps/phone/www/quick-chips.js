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

/** End-of-turn one-tap Next-Step Bubble (UX-08): 1 primary + up to 2 secondary chips; empty array hides bubble. */
export function nextActionsBubbleHtml(actions) {
  const list = Array.isArray(actions) ? actions.slice(0, 3) : [];
  if (!list.length) return "";
  const chips = list
    .map((a, idx) => {
      const primary = a.kind === "primary" || idx === 0;
      const cls = primary ? "uxNextChip primary" : "uxNextChip";
      return `<button type="button" class="${cls}" data-next-idx="${idx}" title="${esc(a.prompt || a.label)}">${esc(a.label)}</button>`;
    })
    .join("");
  return (
    `<div class="uxNextBubble" role="region" aria-label="Suggested next steps">` +
    `<span class="uxNextLabel">Next</span>` +
    `<div class="uxNextChips">${chips}</div>` +
    `<button type="button" class="uxIconDismiss uxNextDismiss" data-next-dismiss aria-label="Dismiss suggestions">✕</button>` +
    `</div>`
  );
}

export function renderNextActionsBubble(el, actions, { onPick, onDismiss } = {}) {
  if (!el) return;
  const list = Array.isArray(actions) ? actions.slice(0, 3) : [];
  const html = nextActionsBubbleHtml(list);
  el.hidden = !html;
  el.innerHTML = html;
  if (!html) return;
  el.onclick = (ev) => {
    if (ev.target.closest("[data-next-dismiss]")) {
      el.hidden = true;
      el.innerHTML = "";
      onDismiss?.();
      return;
    }
    const chip = ev.target.closest("[data-next-idx]");
    if (!chip) return;
    const action = list[Number(chip.getAttribute("data-next-idx"))];
    if (!action) return;
    if (action.confirm && !chip.dataset.armed) {
      chip.dataset.armed = "true";
      chip.classList.add("armed");
      chip.textContent = `Tap again: ${action.label}`;
      return;
    }
    el.hidden = true;
    el.innerHTML = "";
    onPick?.(action);
  };
}
