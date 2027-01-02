/**
 * Progressive OpenUI island with mandatory markdown fallback (S87-19).
 * Extracts fenced ```openui blocks, parses our exact 8-component language into safe HTML/SVG
 * (avoiding positional mismatches with the vendored bundle's React chat library),
 * and degrades gracefully to Markdown + a visible notice on parse errors.
 */
import { escHtml as esc } from "./bots-tab-form.js";

const STATEMENT_RE = /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/;
const CALL_RE = /^([A-Z][A-Za-z0-9_]*)\(([\s\S]*)\)$/;
const OPENUI_FENCE_RE = /```openui\s*\r?\n([\s\S]*?)```/gi;
const VALID_VERBS = new Set([
  "approve",
  "deny",
  "run_routine",
  "save_ledger",
  "raise_cap",
  "open_thread",
  "open_bot_settings",
]);

/** Replace fenced ```openui blocks using `replacer(code)` so companion Markdown stays visible. */
export function extractOpenUIBlocks(text, replacer) {
  return String(text ?? "").replace(OPENUI_FENCE_RE, (_, code) => replacer(String(code ?? "").trim()));
}

/** Split top-level comma-separated arguments respecting quotes, brackets, braces, and parens. */
function splitTopLevel(src) {
  const out = [];
  let cur = "";
  let depth = 0;
  let quote = "";
  let escape = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quote) {
      cur += ch;
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === "[" || ch === "{" || ch === "(") depth += 1;
    else if (ch === "]" || ch === "}" || ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Parse one OpenUI literal, identifier reference, array, object, or inline component call. */
function evalArg(raw, defs, seen = new Set()) {
  const s = String(raw ?? "").trim();
  if (!s) return undefined;
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    try {
      return s.startsWith('"') ? JSON.parse(s) : s.slice(1, -1).replace(/\\'/g, "'");
    } catch {
      return s.slice(1, -1);
    }
  }
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null") return null;
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    return inner ? splitTopLevel(inner).map((item) => evalArg(item, defs, seen)) : [];
  }
  if (s.startsWith("{") && s.endsWith("}")) {
    const obj = {};
    const inner = s.slice(1, -1).trim();
    if (!inner) return obj;
    for (const pair of splitTopLevel(inner)) {
      const colon = pair.indexOf(":");
      if (colon < 0) continue;
      const k = pair.slice(0, colon).trim().replace(/^["']|["']$/g, "");
      obj[k] = evalArg(pair.slice(colon + 1), defs, seen);
    }
    return obj;
  }
  const call = CALL_RE.exec(s);
  if (call) return { __node: true, type: call[1], argsRaw: call[2] };
  if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s) && defs[s] && !seen.has(s)) {
    const d = defs[s];
    const next = new Set(seen);
    next.add(s);
    if (d.kind === "component") return { __node: true, type: d.type, argsRaw: d.argsRaw, ref: s, seen: next };
    return evalArg(d.raw, defs, next);
  }
  return s;
}

/** Render a crisp responsive SVG bar chart for `BarChart(title?, labels, values)`. */
function renderBarChart(args) {
  let title = "";
  let labels = [];
  let values = [];
  if (Array.isArray(args[0])) {
    labels = args[0];
    values = Array.isArray(args[1]) ? args[1] : [];
  } else {
    title = String(args[0] ?? "");
    labels = Array.isArray(args[1]) ? args[1] : [];
    values = Array.isArray(args[2]) ? args[2] : [];
  }
  const count = Math.max(labels.length, values.length);
  if (!count) return "";
  const nums = Array.from({ length: count }, (_, i) => Number(values[i]) || 0);
  const maxVal = Math.max(1, ...nums.map((n) => Math.abs(n)));
  const w = 320;
  const h = 148;
  const padX = 18;
  const padTop = 20;
  const padBot = 30;
  const innerW = w - padX * 2;
  const innerH = h - padTop - padBot;
  const slotW = innerW / count;
  const barW = Math.max(10, Math.min(44, slotW * 0.62));
  const bars = nums
    .map((val, i) => {
      const barH = Math.max(2, (Math.max(0, val) / maxVal) * innerH);
      const x = padX + i * slotW + (slotW - barW) / 2;
      const y = padTop + (innerH - barH);
      const lbl = String(labels[i] ?? i + 1).slice(0, 12);
      const cx = x + barW / 2;
      return (
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="4" fill="var(--accent,#3b82f6)" opacity="0.9"></rect>` +
        `<text x="${cx.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.9">${esc(String(val))}</text>` +
        `<text x="${cx.toFixed(1)}" y="${(h - 10).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.72">${esc(lbl)}</text>`
      );
    })
    .join("");
  return (
    `<figure class="openuiChart">` +
    (title ? `<figcaption class="openuiChartTitle">${esc(title)}</figcaption>` : "") +
    `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title || "Bar chart")}" class="openuiChartSvg">` +
    `<line x1="${padX}" y1="${padTop + innerH}" x2="${w - padX}" y2="${padTop + innerH}" stroke="currentColor" stroke-opacity="0.22" stroke-width="1"></line>` +
    bars +
    `</svg></figure>`
  );
}

/** Render one parsed Iris OpenUI node safely to HTML/SVG (exactly the 8 shipped components). */
function renderNodeHtml(node, defs, depth = 0) {
  if (!node || depth > 8) return "";
  if (typeof node !== "object" || !node.__node) return esc(String(node));
  const seen = node.seen || new Set();
  const args = splitTopLevel(node.argsRaw || "").map((a) => evalArg(a, defs, seen));
  const t = node.type;

  if (t === "Card") {
    const title = typeof args[0] === "string" ? args[0] : "";
    const kids = Array.isArray(args[0]) ? args[0] : Array.isArray(args[1]) ? args[1] : args.slice(title ? 1 : 0);
    return (
      `<div class="openuiCard">` +
      (title ? `<div class="openuiCardTitle">${esc(title)}</div>` : "") +
      kids.map((k) => renderNodeHtml(k, defs, depth + 1)).join("") +
      `</div>`
    );
  }
  if (t === "Text") {
    const content = String(args[0] ?? "");
    const tone = ["body", "muted", "heading", "warn"].includes(args[1]) ? args[1] : "body";
    return `<p class="openuiText openuiTone-${tone}">${esc(content)}</p>`;
  }
  if (t === "Table") {
    const cols = Array.isArray(args[0]) ? args[0] : [];
    const rows = Array.isArray(args[1]) ? args[1] : [];
    const head = cols.map((c) => `<th>${esc(String(c ?? ""))}</th>`).join("");
    const body = rows
      .map((r) => `<tr>${(Array.isArray(r) ? r : [r]).map((c) => `<td>${esc(String(c ?? ""))}</td>`).join("")}</tr>`)
      .join("");
    return `<div class="openuiTableWrap"><table class="openuiTable"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  if (t === "BarChart") return renderBarChart(args);
  if (t === "TaskList") {
    const items = Array.isArray(args[0]) ? args[0] : [];
    const rows = items
      .map((it) => {
        const label = typeof it === "string" ? it : String(it?.label ?? it?.title ?? "");
        const done = Boolean(it?.done);
        return `<li class="${done ? "done" : ""}">${done ? "☑" : "☐"} ${esc(label)}</li>`;
      })
      .join("");
    return `<ul class="openuiTasks">${rows}</ul>`;
  }
  if (t === "Button") {
    const label = String(args[0] ?? "Run");
    const verb = String(args[1] ?? "").trim().toLowerCase();
    const targetId = String(args[2] ?? "");
    const safeVerb = VALID_VERBS.has(verb) ? verb : "";
    return `<button type="button" class="botsBtn openuiBtn" data-openui-verb="${esc(safeVerb || verb)}" data-openui-target="${esc(targetId)}">${esc(label)}</button>`;
  }
  if (t === "Form") {
    const title = String(args[0] ?? "Form");
    const submitLabel = String(args[1] ?? "Submit");
    const verb = String(args[2] ?? "").trim().toLowerCase();
    const fields = Array.isArray(args[3]) ? args[3] : [];
    const inputs = fields
      .map((f) => {
        const name = esc(String(f?.name ?? "field"));
        const label = esc(String(f?.label ?? f?.name ?? "Field"));
        const ftype = ["text", "number", "date", "checkbox"].includes(f?.type) ? f.type : "text";
        if (ftype === "checkbox") {
          return `<label class="openuiCheck"><input type="checkbox" name="${name}"> ${label}</label>`;
        }
        return `<label class="openuiField">${label}<input type="${ftype}" name="${name}"></label>`;
      })
      .join("");
    return (
      `<form class="openuiForm" data-openui-verb="${esc(verb)}">` +
      `<div class="openuiFormTitle">${esc(title)}</div>${inputs}` +
      `<button type="submit" class="botsPrimaryBtn openuiBtn">${esc(submitLabel)}</button></form>`
    );
  }
  if (t === "CodeBlock") {
    const code = String(args[0] ?? "");
    const lang = String(args[1] ?? "");
    return `<pre class="openuiCode"${lang ? ` data-lang="${esc(lang)}"` : ""}><code>${esc(code)}</code></pre>`;
  }
  return `<div class="openuiNotice" role="status">Unsupported component: ${esc(t)}</div>`;
}

/** Close trailing unclosed `{`, `[`, or `(` outside strings so minor LLM omissions like `TaskList([...]` still render. */
function closeUnbalancedDelimiters(expr) {
  const stack = [];
  let quote = "";
  let escape = false;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (quote) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") stack.push(")");
    else if (ch === "[") stack.push("]");
    else if (ch === "{") stack.push("}");
    else if ((ch === ")" || ch === "]" || ch === "}") && stack.length && stack[stack.length - 1] === ch) {
      stack.pop();
    }
  }
  if (quote || !stack.length) return expr;
  return expr + stack.reverse().join("");
}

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
    const rawExpr = m[2].trim();
    const expr = complete ? closeUnbalancedDelimiters(rawExpr) : rawExpr;
    const call = CALL_RE.exec(expr);
    if (!call) {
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

/** Render a parsed Iris OpenUI tree into safe HTML/SVG without external React signature assumptions. */
export function renderOpenUITreeHtml(parsed) {
  if (!parsed?.ok || !parsed.root) return "";
  const rootNode = { __node: true, type: parsed.root.type, argsRaw: parsed.root.argsRaw, seen: new Set(["root"]) };
  const body = renderNodeHtml(rootNode, parsed.defs || {}, 0);
  return `<div class="openuiIsland" data-openui-tree="1" data-streaming="${parsed.pending ? "1" : "0"}">${body}</div>`;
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
    container.innerHTML = renderOpenUITreeHtml(parsed);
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

/** Hydrate all `.openuiSlot[data-openui-src]` elements in `rootEl` using our exact 8-component HTML/SVG renderer. */
export function hydrateOpenUIIslands(rootEl, { onAction } = {}) {
  if (!rootEl?.querySelectorAll) return;
  for (const slot of rootEl.querySelectorAll(".openuiSlot[data-openui-src]")) {
    if (slot.dataset.openuiMounted === "1") continue;
    slot.dataset.openuiMounted = "1";
    const src = slot.getAttribute("data-openui-src") || "";
    const island = createOpenUIIsland({ container: slot, markdown: "", openUI: null });
    island.push(src);
    island.settle();
    if (!onAction) continue;
    for (const btn of slot.querySelectorAll("button[data-openui-verb]")) {
      btn.addEventListener("click", () => {
        onAction(btn.getAttribute("data-openui-verb") || "", {
          targetId: btn.getAttribute("data-openui-target") || "",
        });
      });
    }
    for (const form of slot.querySelectorAll("form[data-openui-verb]")) {
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const raw = Object.fromEntries(new FormData(form));
        onAction(form.getAttribute("data-openui-verb") || "", { ...raw, row: raw });
      });
    }
  }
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
