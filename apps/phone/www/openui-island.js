/**
 * Progressive OpenUI island with mandatory markdown fallback (S87-19).
 * Mounts per `ui` item, accepts streaming chunks, swaps the settled tree, and disposes on scroll-out.
 * Any parse/render error shows the mandatory markdown fallback plus a visible notice.
 */
import { escHtml as esc } from "./bots-tab-form.js";

const STATEMENT_RE = /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/;
const CALL_RE = /^([A-Z][A-Za-z0-9_]*)\(([\s\S]*)\)$/;

/** Lightweight validator/parser for openui-lang statements so truncated streams degrade gracefully. */
export function parseOpenUITree(source, { complete = false } = {}) {
  const raw = String(source ?? "").trim();
  if (!raw) {
    return complete ? { ok: false, root: null, error: "Empty OpenUI payload." } : { ok: true, pending: true, root: null };
  }
  const defs = new Map();
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const m = STATEMENT_RE.exec(line);
    if (!m) {
      if (!complete && i === lines.length - 1) return { ok: true, pending: true, root: null };
      return { ok: false, root: null, error: `Malformed OpenUI line ${i + 1}: ${line.slice(0, 80)}` };
    }
    const expr = m[2].trim();
    const call = CALL_RE.exec(expr);
    if (!call) {
      // Allow balanced primitive/array/object leaf values; reject garbage syntax when complete.
      const leafOk = /^("[\s\S]*"|-?\d+(?:\.\d+)?|true|false|null|\[[\s\S]*\]|\{[\s\S]*\})$/.test(expr);
      if (!leafOk) {
        if (!complete && i === lines.length - 1) return { ok: true, pending: true, root: null };
        return { ok: false, root: null, error: `Invalid OpenUI expression for "${m[1]}".` };
      }
      defs.set(m[1], { kind: "value", raw: expr });
    } else {
      defs.set(m[1], { kind: "component", type: call[1], argsRaw: call[2] });
    }
  }
  if (!defs.has("root")) {
    return complete
      ? { ok: false, root: null, error: "Missing required `root = Card(...)` statement." }
      : { ok: true, pending: true, root: null };
  }
  return { ok: true, pending: !complete, root: defs.get("root"), defs: Object.fromEntries(defs) };
}

/** Render markdown fallback with a visible parse-error notice. */
export function renderMarkdownFallbackHtml(markdown, errorMessage) {
  const notice = errorMessage
    ? `<div class="openuiNotice" role="status" data-openui-notice>Could not render interactive view: ${esc(errorMessage)} Showing markdown instead.</div>`
    : "";
  return `<div class="openuiFallback" data-openui-fallback>${notice}<div class="openuiMd">${esc(markdown || "")}</div></div>`;
}

/** Create one mountable OpenUI island lifecycle controller. */
export function createOpenUIIsland({ container, markdown = "", openUI = globalThis.__OpenUI } = {}) {
  let buffer = "";
  let rootHandle = null;
  let disposed = false;

  const unmountRoot = () => {
    try {
      rootHandle?.unmount?.();
    } catch {
      /* ignore unmount errors */
    }
    rootHandle = null;
  };

  const renderTree = (parsed) => {
    if (!container || disposed) return;
    if (!parsed.ok) {
      unmountRoot();
      container.innerHTML = renderMarkdownFallbackHtml(markdown, parsed.error);
      return;
    }
    if (!parsed.root) {
      container.innerHTML = renderMarkdownFallbackHtml(markdown, "");
      return;
    }
    // Use vendored window.__OpenUI when present in a browser; otherwise render safe structured preview.
    if (openUI?.createRoot && openUI?.Renderer && openUI?.React) {
      if (!rootHandle) rootHandle = openUI.createRoot(container);
      rootHandle.render(
        openUI.React.createElement(openUI.Renderer, {
          response: buffer,
          library: openUI.openuiChatLibrary,
          isStreaming: Boolean(parsed.pending),
        }),
      );
      return;
    }
    const summary = `${parsed.root.type}(${parsed.root.argsRaw.slice(0, 120)})`;
    container.innerHTML = `<div class="openuiIsland" data-openui-tree="1" data-streaming="${parsed.pending ? "1" : "0"}">${esc(summary)}</div>`;
  };

  return {
    push(chunk) {
      if (disposed) return null;
      buffer += String(chunk ?? "");
      const parsed = parseOpenUITree(buffer, { complete: false });
      renderTree(parsed);
      return parsed;
    },
    settle() {
      if (disposed) return null;
      const parsed = parseOpenUITree(buffer, { complete: true });
      renderTree(parsed);
      return parsed;
    },
    dispose() {
      disposed = true;
      unmountRoot();
      if (container) container.innerHTML = "";
    },
    hasRoot() {
      return Boolean(rootHandle);
    },
    getBuffer() {
      return buffer;
    },
  };
}

/** Route an HTML document payload through the island while keeping companion markdown visible (S87-21). */
export function renderHtmlDocumentThroughIsland({ container, openui, markdown = "", openUI = globalThis.__OpenUI } = {}) {
  const island = createOpenUIIsland({ container, markdown, openUI });
  const result = island.push(openui || "");
  const settled = island.settle();
  const mdHtml = `<div class="openuiCompanionMd" data-doc-markdown>${esc(markdown)}</div>`;
  if (container && settled?.ok) {
    container.innerHTML = `${container.innerHTML}${mdHtml}`;
  }
  return { island, result: settled ?? result, markdownPresent: Boolean(markdown) };
}
