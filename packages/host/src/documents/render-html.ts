import { chartSvg } from "./chart-svg.js";
import { esc } from "./chart-parts.js";
import { flowBlocks } from "./flatten.js";
import type { Block, Cell } from "./spec-blocks.js";
import type { DocumentSpec } from "./spec.js";

const STYLE =
  "body{font-family:Arial,Helvetica,sans-serif;max-width:900px;margin:32px auto;padding:24px 20px;background:#0b1020;color:#e7eefc;line-height:1.5}" +
  "table{border-collapse:collapse;width:100%;margin:12px 0;background:#11182c}" +
  "td,th{border:1px solid #24314f;padding:6px 8px;text-align:left;color:#e7eefc}" +
  "th{background:#15203b}" +
  "figure{margin:16px 0}svg{max-width:100%;height:auto;border-radius:10px}";

/** A standalone HTML page. Charts are inline SVG, so the page needs no network and no scripts. */
export function renderHtml(spec: DocumentSpec): string {
  const body = flowBlocks(spec).map(htmlBlock).join("\n");
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(spec.title)}</title><style>${STYLE}</style></head>\n<body><h1>${esc(spec.title)}</h1>\n${body}\n</body></html>\n`;
}

const cellHtml = (v: Cell) => esc(v == null ? "" : String(v));

function htmlTable(columns: string[], rows: Cell[][]): string {
  const head = columns.length
    ? `<tr>${columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>`
    : "";
  const body = rows
    .map((r) => `<tr>${r.map((v) => `<td>${cellHtml(v)}</td>`).join("")}</tr>`)
    .join("");
  return `<table>${head}${body}</table>`;
}

function htmlBlock(b: Block): string {
  switch (b.type) {
    case "heading": {
      const tag = `h${(b.level ?? 1) + 1}`;
      return `<${tag}>${esc(b.text)}</${tag}>`;
    }
    case "paragraph":
      return `<p>${esc(b.text)}</p>`;
    case "bullets":
      return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
    case "table":
      return htmlTable(b.columns, b.rows);
    case "chart":
      return `<figure>${chartSvg(b.chart)}</figure>`;
  }
}
