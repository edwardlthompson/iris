/** Sandboxed Artifact Side-Pane (v1/v2/v3 version history) + 1-tap PDF/DOCX/XLSX/PPTX/CSV export. */
import { exportFileName } from "./export-file-name.js";
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { renderRichMarkdown } from "./rich-markdown.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ART_STORE_KEY = "iris.artifactHistory.v1";
const artifactHistory = new Map();

function loadPersistedArtifacts() {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(ART_STORE_KEY) : null;
    if (!raw) return;
    const obj = JSON.parse(raw);
    for (const [k, v] of Object.entries(obj || {})) {
      if (Array.isArray(v)) artifactHistory.set(k, v.slice(-10));
    }
  } catch {
    /* ignore storage errors */
  }
}

function persistArtifacts() {
  try {
    if (typeof localStorage === "undefined") return;
    const obj = {};
    for (const [k, v] of artifactHistory.entries()) obj[k] = v.slice(-10);
    localStorage.setItem(ART_STORE_KEY, JSON.stringify(obj));
  } catch {
    /* ignore quota errors */
  }
}

loadPersistedArtifacts();

/** Record a new version (v1, v2, v3...) of an artifact by key/title, persisted locally across reloads. */
export function pushArtifactVersion(key, { title, lang, code }) {
  const list = artifactHistory.get(key) || [];
  if (list.length && list[list.length - 1].code === code) return list;
  list.push({ v: list.length + 1, title: title || "Artifact", lang: lang || "html", code: String(code || "") });
  if (list.length > 10) list.shift();
  artifactHistory.set(key, list);
  persistArtifacts();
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

export function openArtifactPane({ key = "default", title = "Artifact Preview", lang = "html", code = "", rawText = "", onExport, onRewriteSelection } = {}) {
  const versions = pushArtifactVersion(key, { title, lang, code });
  let idx = versions.length - 1;
  let editMode = false;
  let diffMode = false;
  const lineDiffText = (prevCode, nextCode) => {
    const a = String(prevCode || "").split(/\r?\n/);
    const b = String(nextCode || "").split(/\r?\n/);
    const out = [];
    const max = Math.max(a.length, b.length);
    for (let i = 0; i < max; i += 1) {
      if (a[i] === b[i]) out.push(`  ${b[i] ?? ""}`);
      else {
        if (i < a.length) out.push(`- ${a[i]}`);
        if (i < b.length) out.push(`+ ${b[i]}`);
      }
    }
    return out.join("\n");
  };
  const render = () => {
    const cur = versions[idx];
    const prev = idx > 0 ? versions[idx - 1] : null;
    const verBtns = versions
      .map((item, i) => `<button type="button" class="opt uxInlineBtn${i === idx ? " active" : ""}" data-art-ver="${i}">v${item.v}</button>`)
      .join("");
    const modeBtns =
      `<button type="button" class="opt uxInlineBtn${!editMode && !diffMode ? " active" : ""}" data-art-mode="preview">Preview</button>` +
      `<button type="button" class="opt uxInlineBtn${editMode ? " active" : ""}" data-art-mode="edit">Edit</button>` +
      (prev ? `<button type="button" class="opt uxInlineBtn${diffMode ? " active" : ""}" data-art-mode="diff">Diff</button>` : "");
    const previewHtml = editMode
      ? `<textarea id="artEditArea" class="uxInput" rows="14" style="font-family:monospace;font-size:12px">${esc(cur.code)}</textarea>` +
        `<div class="uxRow" style="margin:6px 0;gap:6px;flex-wrap:wrap">` +
        `<button type="button" class="opt uxInlineBtn" id="artSaveEdit">Save as v${versions.length + 1}</button>` +
        `<input id="artRewriteInstr" class="uxInput" placeholder="Rewrite instruction for selected text…" style="flex:1;min-width:140px">` +
        `<button type="button" class="opt uxInlineBtn" id="artRewriteSel">Rewrite selection</button>` +
        `</div>`
      : diffMode && prev
        ? `<pre class="artifactCode"><code>${esc(lineDiffText(prev.code, cur.code))}</code></pre>`
        : cur.lang === "html" || cur.lang === "svg"
          ? `<iframe class="artifactFrame" sandbox="allow-scripts" srcdoc="${esc(srcDocFor(cur.lang, cur.code))}"></iframe>`
          : cur.lang === "mermaid"
            ? `<div class="artifactMermaid">${renderRichMarkdown("```mermaid\n" + cur.code + "\n```", { allowExoticHtml: false })}</div>`
            : `<pre class="artifactCode"><code>${esc(cur.code || rawText)}</code></pre>`;
    const hasSvg = cur.lang === "svg" || /<svg\b/i.test(String(rawText || cur.code || ""));
    const fmts = hasSvg ? ["png", "svg", "pdf", "pptx", "xlsx", "docx", "csv", "html"] : ["pdf", "pptx", "xlsx", "docx", "csv", "html"];
    const exportBar = fmts
      .map((fmt) => `<button type="button" class="opt uxInlineBtn" data-art-exp="${fmt}">${fmt.toUpperCase()}</button>`)
      .join("");
    const body = openSheet(
      `<h3>${esc(cur.title)}</h3>` +
        `<div class="uxRow" style="flex-wrap:wrap;gap:6px;margin-bottom:8px">${verBtns}${modeBtns}</div>` +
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
    body.querySelectorAll("[data-art-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        const m = b.getAttribute("data-art-mode");
        editMode = m === "edit";
        diffMode = m === "diff";
        render();
      }),
    );
    body.querySelector("#artSaveEdit")?.addEventListener("click", () => {
      const nextCode = body.querySelector("#artEditArea")?.value ?? cur.code;
      pushArtifactVersion(key, { title: cur.title, lang: cur.lang, code: nextCode });
      idx = versions.length - 1;
      editMode = false;
      render();
    });
    body.querySelector("#artRewriteSel")?.addEventListener("click", async () => {
      const ta = body.querySelector("#artEditArea");
      const instr = body.querySelector("#artRewriteInstr")?.value?.trim();
      if (!ta || !instr) return;
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? start;
      const selected = start !== end ? ta.value.slice(start, end) : ta.value;
      const rewritten =
        typeof onRewriteSelection === "function"
          ? await onRewriteSelection({ selected, instruction: instr, fullText: ta.value })
          : `/* ${instr} */\n${selected}`;
      const nextCode = start !== end ? ta.value.slice(0, start) + rewritten + ta.value.slice(end) : rewritten;
      pushArtifactVersion(key, { title: cur.title, lang: cur.lang, code: nextCode });
      idx = versions.length - 1;
      editMode = false;
      render();
    });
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
  a.download = exportFileName(fileName);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
