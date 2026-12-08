/** Sandboxed Artifact Side-Pane (v1/v2/v3 version history) + 1-tap PDF/DOCX/XLSX/PPTX/CSV export. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const artifactHistory = new Map();

/** Record a new version (v1, v2, v3...) of an artifact by key/title. */
export function pushArtifactVersion(key, { title, lang, code }) {
  const list = artifactHistory.get(key) || [];
  if (list.length && list[list.length - 1].code === code) return list;
  list.push({ v: list.length + 1, title: title || "Artifact", lang: lang || "html", code: String(code || "") });
  if (list.length > 10) list.shift();
  artifactHistory.set(key, list);
  return list;
}

export function extractRenderableArtifact(text) {
  const m = /```(html|svg|mermaid)\r?\n([\s\S]*?)```/i.exec(String(text || ""));
  if (!m) return null;
  return { lang: m[1].toLowerCase(), code: m[2].trim() };
}

function srcDocFor(lang, code) {
  if (lang === "svg") {
    return `<!doctype html><html><body style="margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#0b1120">${code}</body></html>`;
  }
  return code;
}

export function openArtifactPane({ key = "default", title = "Artifact Preview", lang = "html", code = "", rawText = "", onExport } = {}) {
  const versions = pushArtifactVersion(key, { title, lang, code });
  let idx = versions.length - 1;
  const render = () => {
    const cur = versions[idx];
    const verBtns = versions
      .map((item, i) => `<button type="button" class="opt uxInlineBtn${i === idx ? " active" : ""}" data-art-ver="${i}">v${item.v}</button>`)
      .join("");
    const previewHtml =
      cur.lang === "html" || cur.lang === "svg"
        ? `<iframe class="artifactFrame" sandbox="allow-scripts" srcdoc="${esc(srcDocFor(cur.lang, cur.code))}"></iframe>`
        : `<pre class="artifactCode"><code>${esc(cur.code || rawText)}</code></pre>`;
    const exportBar = ["pdf", "docx", "xlsx", "pptx", "csv", "html"]
      .map((fmt) => `<button type="button" class="opt uxInlineBtn" data-art-exp="${fmt}">${fmt.toUpperCase()}</button>`)
      .join("");
    const body = openSheet(
      `<h3>${esc(cur.title)}</h3>` +
        `<div class="uxRow" style="flex-wrap:wrap;gap:6px;margin-bottom:8px">${verBtns}</div>` +
        previewHtml +
        `<div class="uxSectionHead">Export</div>` +
        `<div class="uxRow" style="flex-wrap:wrap;gap:6px">${exportBar}</div>` +
        closeButtonHtml(),
    );
    body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
    body.querySelectorAll("[data-art-ver]").forEach((b) =>
      b.addEventListener("click", () => {
        idx = Number(b.getAttribute("data-art-ver") || 0);
        render();
      }),
    );
    body.querySelectorAll("[data-art-exp]").forEach((b) =>
      b.addEventListener("click", () => {
        const fmt = b.getAttribute("data-art-exp");
        if (fmt && onExport) onExport(fmt, cur.title, rawText || cur.code);
      }),
    );
  };
  render();
}

export function triggerBase64Download(fileName, mime, base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: mime || "application/octet-stream" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
