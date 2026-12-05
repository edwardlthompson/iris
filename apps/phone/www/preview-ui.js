/** Live Localhost Preview pane (P8): renders allowlisted host dev servers inside Dual/Files pane. */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function previewToolbarHtml(ports = [], activePort = 5173, currentPath = "/") {
  const pills = (ports.length ? ports : [{ port: 3000, live: false }, { port: 5173, live: false }, { port: 8787, live: false }])
    .map(
      (p) =>
        `<button type="button" class="uxFilterPill${Number(p.port) === Number(activePort) ? " on" : ""}" data-prev-port="${p.port}">` +
        `<span class="dot${p.live ? " ok" : ""}"></span> :${p.port}</button>`,
    )
    .join("");
  return (
    `<div class="uxPrevBar">` +
    `<div class="uxFilterBar" role="tablist" aria-label="Localhost dev ports">${pills}</div>` +
    `<div class="uxInputRow">` +
    `<input id="uxPrevPath" value="${esc(currentPath)}" placeholder="/" aria-label="Preview URL path">` +
    `<button type="button" class="opt uxInlineBtn" data-prev-go>Load</button>` +
    `<button type="button" class="opt uxInlineBtn" data-prev-probe title="Scan active ports">Scan</button>` +
    `</div>` +
    `</div>`
  );
}

export function renderPreviewPane(el, state = {}, { onSelectPort, onLoadPath, onProbe } = {}) {
  if (!el) return;
  const port = state.port || 5173;
  const path = state.path || "/";
  const head = previewToolbarHtml(state.ports || [], port, path);
  let body = "";
  if (state.loading) {
    body = `<div class="leEmpty">Loading http://127.0.0.1:${port}${esc(path)}…</div>`;
  } else if (state.error) {
    body = `<div class="leEmpty">${esc(state.error)}<br><small>Start your dev server on :3000, :4173, :5173, :8000, :8080, or :8787 and tap Scan.</small></div>`;
  } else if (state.html) {
    body = `<iframe class="uxPrevFrame" sandbox="allow-scripts allow-forms" title="Localhost preview"></iframe>`;
  } else {
    body = `<div class="leEmpty">Tap a live port above or press Load to preview localhost UI changes on your phone.</div>`;
  }
  el.innerHTML = `${head}<div class="uxPrevBody">${body}</div>`;
  const frame = el.querySelector("iframe.uxPrevFrame");
  if (frame && state.html) frame.srcdoc = state.html;

  el.onclick = (ev) => {
    const portBtn = ev.target.closest("[data-prev-port]");
    if (portBtn) return onSelectPort?.(Number(portBtn.getAttribute("data-prev-port")));
    if (ev.target.closest("[data-prev-probe]")) return onProbe?.();
    if (ev.target.closest("[data-prev-go]")) {
      const nextPath = el.querySelector("#uxPrevPath")?.value || "/";
      onLoadPath?.(port, nextPath);
    }
  };
}
