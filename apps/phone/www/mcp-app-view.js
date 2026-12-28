/**
 * Sandboxed MCP Apps inline HTML/UI resource viewer compliant with `io.modelcontextprotocol/ui`
 * (`modelcontextprotocol/ext-apps` spec, INSP-30):
 * - capability negotiation descriptor
 * - `_meta.ui.csp` safe CSP injection into srcdoc
 * - source/origin/schema-validated `postMessage` bridge with payload size cap and cleanup disposer
 */

export const MCP_UI_EXTENSION = "io.modelcontextprotocol/ui";
export const MCP_UI_PROTOCOL_VERSION = "2026-01";
const MAX_MESSAGE_BYTES = 32_768;

export function createUiCapabilities() {
  return {
    extensions: {
      [MCP_UI_EXTENSION]: {
        mimeTypes: ["text/html;profile=mcp-app"],
        sandbox: ["allow-scripts"],
      },
    },
  };
}

function safeOriginList(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((item) => typeof item === "string" && /^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(item));
}

export function buildCspMetaContent(cspMeta = {}) {
  const connect = safeOriginList(cspMeta.connectDomains);
  const resources = safeOriginList(cspMeta.resourceDomains);
  const frame = safeOriginList(cspMeta.frameDomains);
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    `img-src data: blob:${resources.length ? " " + resources.join(" ") : ""}`,
    `connect-src ${connect.length ? connect.join(" ") : "'none'"}`,
    `frame-src ${frame.length ? frame.join(" ") : "'none'"}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

export function injectUiCsp(html, cspMeta = {}) {
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${buildCspMetaContent(cspMeta)}">`;
  const raw = String(html || "");
  if (/<head[^>]*>/i.test(raw)) return raw.replace(/<head[^>]*>/i, (m) => `${m}${metaTag}`);
  return `<!doctype html><html><head>${metaTag}</head><body>${raw}</body></html>`;
}

export function validateMcpAppMessage(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  let serialized = "";
  try {
    serialized = JSON.stringify(data);
  } catch {
    return null;
  }
  if (serialized.length > MAX_MESSAGE_BYTES) return null;
  if (data.jsonrpc === "2.0" && typeof data.method === "string") return data;
  if (typeof data.type === "string" && data.type.length <= 64) return data;
  return null;
}

export function buildMcpAppFrame({ title = "MCP App", html = "", meta = {}, onMessage } = {}) {
  if (typeof document === "undefined") return null;
  const wrap = document.createElement("div");
  wrap.className = "mcpAppCard";
  wrap.dataset.mcpUi = MCP_UI_EXTENSION;
  wrap.style.cssText =
    "border:1px solid var(--border,#334155);border-radius:10px;overflow:hidden;margin:8px 0;background:#0f172a";
  const head = document.createElement("div");
  head.style.cssText =
    "padding:6px 10px;font-size:12px;font-weight:600;border-bottom:1px solid var(--border,#334155);color:#cbd5e1";
  head.textContent = title;
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("title", title);
  frame.style.cssText = "width:100%;min-height:220px;border:0;background:#fff";
  frame.srcdoc = injectUiCsp(html, meta?.ui?.csp || {});
  const listener = (ev) => {
    if (ev.source !== frame.contentWindow) return;
    if (ev.origin !== "null" && ev.origin !== window.location?.origin) return;
    const msg = validateMcpAppMessage(ev.data);
    if (msg && typeof onMessage === "function") onMessage(msg);
  };
  if (typeof onMessage === "function" && typeof window !== "undefined") {
    window.addEventListener("message", listener);
  }
  wrap.dispose = () => {
    if (typeof window !== "undefined") window.removeEventListener("message", listener);
    frame.srcdoc = "";
  };
  wrap.appendChild(head);
  wrap.appendChild(frame);
  return wrap;
}
