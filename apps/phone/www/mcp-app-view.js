/** Sandboxed MCP Apps inline HTML/UI resource viewer (A-040). */

export function buildMcpAppFrame({ title = "MCP App", html = "", onMessage } = {}) {
  if (typeof document === "undefined") return null;
  const wrap = document.createElement("div");
  wrap.className = "mcpAppCard";
  wrap.style.cssText =
    "border:1px solid var(--border,#334155);border-radius:10px;overflow:hidden;margin:8px 0;background:#0f172a";
  const head = document.createElement("div");
  head.style.cssText =
    "padding:6px 10px;font-size:12px;font-weight:600;border-bottom:1px solid var(--border,#334155);color:#cbd5e1";
  head.textContent = title;
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("title", title);
  frame.style.cssText = "width:100%;min-height:220px;border:0;background:#fff";
  frame.srcdoc = String(html || "");
  if (typeof onMessage === "function") {
    window.addEventListener("message", (ev) => {
      if (ev.source !== frame.contentWindow) return;
      onMessage(ev.data);
    });
  }
  wrap.appendChild(head);
  wrap.appendChild(frame);
  return wrap;
}
