/** Saved per-repo prompt chips above the composer + Test & CI failure fix cards (P5). */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const DEFAULT_CHIPS = [
  { id: "def-test", label: "Run tests", prompt: "Run the test suite and report any failures." },
  { id: "def-ci", label: "Fix CI", prompt: "Run typecheck, lint, and tests, then fix any failing checks." },
  { id: "def-diff", label: "Review diff", action: "diff" },
  { id: "def-status", label: "/status", prompt: "/status" },
];

function storageKey(repo) {
  return `iris.chips.${String(repo || "default").toLowerCase().replace(/[^a-z0-9_-]/g, "_")}`;
}

function defaultStore(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function loadRepoChips(repo, storage) {
  try {
    const raw = defaultStore(storage)?.getItem(storageKey(repo));
    const custom = raw ? JSON.parse(raw) : [];
    const valid = Array.isArray(custom)
      ? custom.filter((c) => c && typeof c.label === "string" && typeof c.prompt === "string")
      : [];
    return [...DEFAULT_CHIPS, ...valid];
  } catch {
    return [...DEFAULT_CHIPS];
  }
}

export function saveRepoChip(repo, label, prompt, storage) {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt) return loadRepoChips(repo, storage);
  const cleanLabel = String(label || cleanPrompt).trim().slice(0, 24);
  try {
    const st = defaultStore(storage);
    const raw = st?.getItem(storageKey(repo));
    const custom = Array.isArray(raw ? JSON.parse(raw) : null) ? JSON.parse(raw) : [];
    const id = `u-${Date.now().toString(36)}`;
    const next = [...custom.filter((c) => c.prompt !== cleanPrompt).slice(-7), { id, label: cleanLabel, prompt: cleanPrompt }];
    st?.setItem(storageKey(repo), JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return loadRepoChips(repo, storage);
}

export function removeRepoChip(repo, id, storage) {
  try {
    const st = defaultStore(storage);
    const raw = st?.getItem(storageKey(repo));
    const custom = Array.isArray(raw ? JSON.parse(raw) : null) ? JSON.parse(raw) : [];
    st?.setItem(storageKey(repo), JSON.stringify(custom.filter((c) => c.id !== id)));
  } catch {
    /* ignore */
  }
  return loadRepoChips(repo, storage);
}

export function quickChipsHtml(chips = []) {
  const items = chips
    .map((c) => {
      const custom = String(c.id || "").startsWith("u-");
      const rm = custom
        ? `<span class="qcRemove" data-chip-rm="${esc(c.id)}" role="button" tabindex="0" aria-label="Remove ${esc(c.label)}">×</span>`
        : "";
      return (
        `<button type="button" class="qcPill" data-chip-id="${esc(c.id)}">` +
        `<span>${esc(c.label)}</span>${rm}</button>`
      );
    })
    .join("");
  return `${items}<button type="button" class="qcPill qcSave" data-chip-save title="Pin typed message as a quick action">+ Pin</button>`;
}

export function bindQuickChips(el, { getRepo, getDraft, onPrompt, onDiff } = {}) {
  if (!el) return { refresh: () => {} };
  const refresh = () => {
    const chips = loadRepoChips(getRepo?.() || "default");
    el.innerHTML = quickChipsHtml(chips);
    el._chips = chips;
  };
  el.onclick = (ev) => {
    const rm = ev.target.closest("[data-chip-rm]");
    if (rm) {
      ev.stopPropagation();
      removeRepoChip(getRepo?.() || "default", rm.getAttribute("data-chip-rm"));
      refresh();
      return;
    }
    if (ev.target.closest("[data-chip-save]")) {
      const draft = String(getDraft?.() || "").trim();
      if (!draft) return;
      saveRepoChip(getRepo?.() || "default", draft.slice(0, 20), draft);
      refresh();
      return;
    }
    const pill = ev.target.closest("[data-chip-id]");
    if (!pill) return;
    const hit = (el._chips || []).find((c) => c.id === pill.getAttribute("data-chip-id"));
    if (!hit) return;
    if (hit.action === "diff") onDiff?.();
    else if (hit.prompt) onPrompt?.(hit.prompt);
  };
  refresh();
  return { refresh };
}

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
