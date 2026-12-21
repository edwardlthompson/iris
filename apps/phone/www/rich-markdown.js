/**
 * Shared rich Markdown + exotic media renderer for Code chats, Chatbots, and Scheduled Bots.
 */
import { isLoopbackUrl } from "./link-guard.js";

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeHref(url) {
  const u = String(url ?? "").trim();
  if (/^(https?:\/\/|mailto:|\/|\.\/)/i.test(u)) return u;
  return "#";
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function parseTableAlign(sepLine, expectedCols) {
  const cells = splitTableRow(sepLine);
  if (cells.length !== expectedCols || cells.length === 0) return null;
  const aligns = [];
  for (const c of cells) {
    if (!/^:?-{3,}:?$/.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) aligns.push("center");
    else if (c.endsWith(":")) aligns.push("right");
    else if (c.startsWith(":")) aligns.push("left");
    else aligns.push("");
  }
  return aligns;
}

function renderMathExpr(expr) {
  let s = esc(expr.trim());
  const map = {
    "\\\\alpha": "α", "\\\\beta": "β", "\\\\gamma": "γ", "\\\\delta": "δ",
    "\\\\theta": "θ", "\\\\lambda": "λ", "\\\\mu": "μ", "\\\\pi": "π",
    "\\\\sigma": "σ", "\\\\omega": "ω", "\\\\sum": "∑", "\\\\prod": "∏",
    "\\\\int": "∫", "\\\\infty": "∞", "\\\\approx": "≈", "\\\\neq": "≠",
    "\\\\le": "≤", "\\\\ge": "≥", "\\\\times": "×", "\\\\cdot": "·",
    "\\\\pm": "±", "\\\\to": "→", "\\\\rightarrow": "→", "\\\\sqrt": "√",
    "\\\\forall": "∀", "\\\\exists": "∃", "\\\\in": "∈", "\\\\notin": "∉",
    "\\\\subset": "⊂", "\\\\cup": "∪", "\\\\cap": "∩", "\\\\equiv": "≡",
    "\\\\partial": "∂", "\\\\nabla": "∇", "\\\\Omega": "Ω", "\\\\Delta": "Δ",
    "\\\\Sigma": "Σ", "\\\\phi": "φ", "\\\\epsilon": "ε", "\\\\lim": "lim",
  };
  for (const [k, v] of Object.entries(map)) s = s.replace(new RegExp(k, "g"), v);
  s = s.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '<span class="mdFrac"><span>$1</span><span>$2</span></span>');
  s = s.replace(/\^\{([^}]+)\}|\^([A-Za-z0-9+-]+)/g, (_, a, b) => `<sup>${a || b}</sup>`);
  s = s.replace(/_\{([^}]+)\}|_([A-Za-z0-9]+)/g, (_, a, b) => `<sub>${a || b}</sub>`);
  return s;
}

function renderSequenceSvg(code) {
  const msgs = [];
  const actorSet = new Set();
  for (const raw of String(code || "").split("\n")) {
    const m = /^\s*([A-Za-z0-9_]+)\s*-+>>?\s*([A-Za-z0-9_]+)\s*:\s*(.+)$/.exec(raw);
    if (!m) continue;
    actorSet.add(m[1]);
    actorSet.add(m[2]);
    msgs.push({ from: m[1], to: m[2], text: m[3].trim() });
  }
  if (!msgs.length) return "";
  const actors = [...actorSet];
  const colW = 140;
  const w = Math.max(300, actors.length * colW + 40);
  const h = msgs.length * 42 + 86;
  const xOf = (a) => 70 + actors.indexOf(a) * colW;
  const heads = actors
    .map(
      (a) =>
        `<rect x="${xOf(a) - 48}" y="12" width="96" height="28" rx="6" fill="#1e293b" stroke="#38bdf8"/>` +
        `<text x="${xOf(a)}" y="30" fill="#f1f5f9" font-size="11" text-anchor="middle">${esc(a.slice(0, 14))}</text>` +
        `<line x1="${xOf(a)}" y1="40" x2="${xOf(a)}" y2="${h - 14}" stroke="#475569" stroke-dasharray="4 3"/>`,
    )
    .join("");
  const arrows = msgs
    .map((m, i) => {
      const y = 66 + i * 42;
      const x1 = xOf(m.from);
      const x2 = xOf(m.to);
      return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#60a5fa" stroke-width="1.5" marker-end="url(#mdSeqArr)"/><text x="${(x1 + x2) / 2}" y="${y - 6}" fill="#cbd5e1" font-size="10" text-anchor="middle">${esc(m.text.slice(0, 28))}</text>`;
    })
    .join("");
  return `<svg class="mdMermaidSvg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px"><defs><marker id="mdSeqArr" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#60a5fa"/></marker></defs>${heads}${arrows}</svg>`;
}

function renderMermaidSvg(code) {
  const src = String(code || "");
  if (/^\s*sequenceDiagram/m.test(src)) return renderSequenceSvg(src);
  if (/^\s*(classDiagram|erDiagram)/m.test(src)) {
    const names = [...src.matchAll(/^\s*(?:class\s+)?([A-Za-z0-9_]+)\s*\{/gm)].map((m) => m[1]);
    if (names.length) {
      const w = Math.max(260, Math.min(3, names.length) * 165);
      const h = Math.ceil(names.length / 3) * 66 + 24;
      const boxes = names
        .map((n, i) => {
          const x = 16 + (i % 3) * 160;
          const y = 16 + Math.floor(i / 3) * 64;
          return `<rect x="${x}" y="${y}" width="140" height="44" rx="6" fill="#1e293b" stroke="#a78bfa"/><text x="${x + 70}" y="${y + 26}" fill="#f1f5f9" font-size="11.5" text-anchor="middle">${esc(n.slice(0, 18))}</text>`;
        })
        .join("");
      return `<svg class="mdMermaidSvg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px">${boxes}</svg>`;
    }
  }
  const edges = [];
  const nodes = new Map();
  const addNode = (id, label) => {
    const clean = id.trim();
    if (!nodes.has(clean)) nodes.set(clean, label ? label.replace(/^["'\[]|["'\]]$/g, "") : clean);
  };
  for (const raw of String(code || "").split("\n")) {
    const m = /^\s*([A-Za-z0-9_]+)(?:\[([^\]]+)\]|\(([^)]+)\))?\s*--+[->]+\s*(?:\|([^|]+)\|)?\s*([A-Za-z0-9_]+)(?:\[([^\]]+)\]|\(([^)]+)\))?/.exec(raw);
    if (!m) continue;
    addNode(m[1], m[2] || m[3]);
    addNode(m[5], m[6] || m[7]);
    edges.push({ from: m[1], to: m[5], label: (m[4] || "").trim() });
  }
  if (!edges.length) return "";
  const list = [...nodes.keys()];
  const pos = new Map(list.map((id, i) => [id, { x: 24 + (i % 3) * 170, y: 24 + Math.floor(i / 3) * 76 }]));
  const w = Math.min(560, Math.max(240, Math.min(3, list.length) * 175));
  const h = Math.max(96, Math.ceil(list.length / 3) * 78 + 20);
  const lines = edges
    .map((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return "";
      const mx = (a.x + b.x) / 2 + 65;
      const my = (a.y + b.y) / 2 + 16;
      return `<line x1="${a.x + 65}" y1="${a.y + 18}" x2="${b.x + 65}" y2="${b.y + 18}" stroke="#60a5fa" stroke-width="1.6" marker-end="url(#mdArr)"/>${e.label ? `<text x="${mx}" y="${my}" fill="#cbd5e1" font-size="10" text-anchor="middle">${esc(e.label)}</text>` : ""}`;
    })
    .join("");
  const boxes = list
    .map((id) => {
      const p = pos.get(id);
      const lbl = nodes.get(id) || id;
      return `<g><rect x="${p.x}" y="${p.y}" width="130" height="36" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-width="1.2"/><text x="${p.x + 65}" y="${p.y + 22}" fill="#f1f5f9" font-size="11.5" text-anchor="middle">${esc(lbl.slice(0, 18))}</text></g>`;
    })
    .join("");
  return `<svg class="mdMermaidSvg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px"><defs><marker id="mdArr" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#60a5fa"/></marker></defs>${lines}${boxes}</svg>`;
}

export function inlineMd(s) {
  const placeholders = [];
  const hold = (html) => {
    const idx = placeholders.push(html) - 1;
    return `\u0001I${idx}\u0001`;
  };

  let out = esc(s);
  out = out.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${code}</code>`));
  out = out.replace(/\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g, (full, expr) =>
    /^\d+(?:[.,]\d+)?$/.test(expr) ? full : hold(`<span class="mdMath">${renderMathExpr(expr)}</span>`),
  );
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) =>
    hold(`<img class="mdInlineImg" src="${esc(safeHref(url))}" alt="${alt}" loading="lazy" />`),
  );
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) =>
    isLoopbackUrl(url)
      ? hold(`${label} (${url})`)
      : hold(`<a class="mdLink" href="${esc(safeHref(url))}" target="_blank" rel="noopener">${label}</a>`),
  );
  // A trailing sentence mark stays out of the link: "see https://x.com/data." links to https://x.com/data.
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]*[^\s<).,;:!?])/g, (_, pre, url) =>
    isLoopbackUrl(url)
      ? `${pre}${hold(url)}`
      : `${pre}${hold(`<a class="mdLink" href="${esc(safeHref(url))}" target="_blank" rel="noopener">${url}</a>`)}`,
  );
  out = out.replace(/\*\*\*([^*\n]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  out = out.replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
  out = out.replace(/(^|[^\w_])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
  out = out.replace(/\u0001I(\d+)\u0001/g, (_, idx) => placeholders[Number(idx)] ?? "");
  return out;
}

const RAW_HTML_BLOCK_RE =
  /(<(svg|div|section|article|table|details|figure|canvas)\b[\s\S]*?<\/\2>)/gi;

function renderProseBlock(rawText) {
  const lines = String(rawText || "").split("\n");
  const out = [];
  let list = null;
  let quoteLines = [];
  let i = 0;

  const flushList = () => {
    if (!list) return;
    const cls = list.task ? ' class="mdTaskList"' : "";
    out.push(`<${list.tag}${cls}>${list.items.join("")}</${list.tag}>`);
    list = null;
  };

  const flushQuote = () => {
    if (!quoteLines.length) return;
    const first = quoteLines[0].trim();
    const calloutMatch = first.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
    if (calloutMatch) {
      const kind = calloutMatch[1].toLowerCase();
      const title = calloutMatch[2] || calloutMatch[1].toUpperCase();
      const bodyLines = quoteLines.slice(1).map((l) => (l.trim() ? `<p>${inlineMd(l)}</p>` : ""));
      out.push(
        `<div class="mdCallout mdCallout-${kind}"><div class="mdCalloutTitle">${esc(title)}</div><div class="mdCalloutBody">${bodyLines.join("")}</div></div>`,
      );
    } else {
      const body = quoteLines.map((l) => (l.trim() ? `<p>${inlineMd(l)}</p>` : "")).join("");
      out.push(`<blockquote class="mdQuote">${body}</blockquote>`);
    }
    quoteLines = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      flushQuote();
      i += 1;
      continue;
    }

    const blockMatch = trimmed.match(/^\u0000B(\d+)\u0000$/);
    if (blockMatch) {
      flushList();
      flushQuote();
      out.push(`\u0000B${blockMatch[1]}\u0000`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith(">")) {
      flushList();
      quoteLines.push(trimmed.replace(/^>\s?/, ""));
      i += 1;
      continue;
    }
    flushQuote();

    if (/^(\*\s*){3,}$|^(\-\s*){3,}$|^(_\s*){3,}$/.test(trimmed)) {
      flushList();
      out.push('<hr class="mdHr" />');
      i += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushList();
      const lvl = heading[1].length;
      out.push(`<h${lvl} class="mdH${lvl}">${inlineMd(heading[2])}</h${lvl}>`);
      i += 1;
      continue;
    }

    if (trimmed.includes("|") && i + 1 < lines.length) {
      const headers = splitTableRow(trimmed);
      const aligns = parseTableAlign(lines[i + 1].trim(), headers.length);
      if (aligns) {
        flushList();
        const ths = headers
          .map((h, col) => {
            const align = aligns[col] ? ` style="text-align:${aligns[col]}"` : "";
            return `<th${align}>${inlineMd(h)}</th>`;
          })
          .join("");
        const rows = [];
        i += 2;
        while (i < lines.length && lines[i].trim().includes("|") && !/^\s*$/.test(lines[i])) {
          const cells = splitTableRow(lines[i]);
          const tds = headers
            .map((_, col) => {
              const align = aligns[col] ? ` style="text-align:${aligns[col]}"` : "";
              return `<td${align}>${inlineMd(cells[col] ?? "")}</td>`;
            })
            .join("");
          rows.push(`<tr>${tds}</tr>`);
          i += 1;
        }
        out.push(
          `<div class="mdTableWrap"><table class="mdTable"><thead><tr>${ths}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`,
        );
        continue;
      }
    }

    const taskMatch = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      if (!list || list.tag !== "ul" || !list.task) {
        flushList();
        list = { tag: "ul", task: true, items: [] };
      }
      const checked = taskMatch[1].toLowerCase() === "x";
      list.items.push(
        `<li class="mdTaskItem"><span class="mdCheck${checked ? " isChecked" : ""}">${checked ? "✓" : ""}</span><span>${inlineMd(taskMatch[2])}</span></li>`,
      );
      i += 1;
      continue;
    }

    const ulMatch = line.match(/^\s*[-*+]\s+(.*)$/);
    if (ulMatch) {
      if (!list || list.tag !== "ul" || list.task) {
        flushList();
        list = { tag: "ul", task: false, items: [] };
      }
      list.items.push(`<li>${inlineMd(ulMatch[1])}</li>`);
      i += 1;
      continue;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      if (!list || list.tag !== "ol") {
        flushList();
        list = { tag: "ol", task: false, items: [] };
      }
      list.items.push(`<li>${inlineMd(olMatch[1])}</li>`);
      i += 1;
      continue;
    }

    flushList();
    out.push(`<p>${inlineMd(trimmed)}</p>`);
    i += 1;
  }

  flushList();
  flushQuote();
  return out.join("");
}

export function renderRichMarkdown(raw, { allowExoticHtml = true } = {}) {
  const text = String(raw || "").replace(/\r\n/g, "\n");
  const blocks = [];
  const holdBlock = (html) => {
    const idx = blocks.push(html) - 1;
    return `\n\u0000B${idx}\u0000\n`;
  };

  let segmented = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) =>
    holdBlock(`<div class="mdMathBlock">${renderMathExpr(expr)}</div>`),
  );
  segmented = segmented.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, langRaw, codeRaw) => {
    const lang = (langRaw || "").toLowerCase();
    const code = codeRaw.replace(/\n$/, "");
    if (allowExoticHtml && (lang === "html" || lang === "htm" || lang === "svg")) {
      return holdBlock(`<div class="botRichMedia">${code}</div>`);
    }
    if (lang === "mermaid") {
      const svg = renderMermaidSvg(code);
      return holdBlock(
        `<div class="botRichMedia mdMermaidWrap">${svg}<details class="mdMermaidSrc"><summary>Mermaid source <button type="button" class="agCopyBtn" data-copy-code>Copy</button></summary><pre class="agPre"><span class="agLang">mermaid</span><code>${esc(code)}</code></pre></details></div>`,
      );
    }
    const copyBtn = `<button type="button" class="agCopyBtn" data-copy-code>Copy</button>`;
    return holdBlock(
      `<pre class="agPre"><div class="agPreHead">${langRaw ? `<span class="agLang">${esc(langRaw)}</span>` : "<span></span>"}${copyBtn}</div><code>${esc(code)}</code></pre>`,
    );
  });

  if (allowExoticHtml) {
    segmented = segmented.replace(RAW_HTML_BLOCK_RE, (full) =>
      holdBlock(`<div class="botRichMedia">${full}</div>`),
    );
  }

  let html = renderProseBlock(segmented);
  html = html.replace(/\u0000B(\d+)\u0000/g, (_, idx) => blocks[Number(idx)] ?? "");
  return html || "<p></p>";
}
