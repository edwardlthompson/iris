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
    `<button type="button" class="opt uxInlineBtn" data-prev-pick title="Design mode: pick element">🎯 Pick</button>` +
    `</div>` +
    `</div>`
  );
}

export function injectDesignPicker(html) {
  const script = `<script>document.addEventListener("click",function(e){if(!window.__irisPick)return;e.preventDefault();e.stopPropagation();var t=e.target;var sel=t.id?"#"+t.id:(t.tagName.toLowerCase()+(t.className&&typeof t.className==="string"?"."+t.className.trim().split(/\\s+/).slice(0,2).join("."):""));parent.postMessage({type:"iris_pick_el",selector:sel,text:(t.textContent||"").trim().slice(0,60)},"*");},true);window.addEventListener("message",function(ev){if(ev.data&&ev.data.type==="iris_pick_mode")window.__irisPick=!!ev.data.on;});</script>`;
  return String(html || "").includes("</body>")
    ? String(html).replace("</body>", `${script}</body>`)
    : `${html}${script}`;
}

export function renderPreviewPane(el, state = {}, { onSelectPort, onLoadPath, onProbe, onPickElement } = {}) {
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
  if (frame && state.html) frame.srcdoc = injectDesignPicker(state.html);
  let pickOn = false;
  if (onPickElement && !window.__irisPickBound) {
    window.__irisPickBound = true;
    window.addEventListener("message", (ev) => {
      const liveFrame = el.querySelector("iframe.uxPrevFrame");
      if (!liveFrame || ev.source !== liveFrame.contentWindow) return;
      if (ev.data?.type === "iris_pick_el") onPickElement(ev.data);
    });
  }

  el.onclick = (ev) => {
    const portBtn = ev.target.closest("[data-prev-port]");
    if (portBtn) return onSelectPort?.(Number(portBtn.getAttribute("data-prev-port")));
    if (ev.target.closest("[data-prev-probe]")) return onProbe?.();
    if (ev.target.closest("[data-prev-pick]")) {
      pickOn = !pickOn;
      ev.target.closest("[data-prev-pick]").classList.toggle("on", pickOn);
      frame?.contentWindow?.postMessage({ type: "iris_pick_mode", on: pickOn }, "*");
      return;
    }
    if (ev.target.closest("[data-prev-go]")) {
      const nextPath = el.querySelector("#uxPrevPath")?.value || "/";
      onLoadPath?.(port, nextPath);
    }
  };
}
