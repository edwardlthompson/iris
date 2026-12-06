import { flowBlocks } from "./flatten.js";
import type { Block, ChartSpec, Cell } from "./spec-blocks.js";
import type { DocumentSpec } from "./spec.js";

type Table = { columns: string[]; rows: Cell[][] };

/** Markdown or plain text, or CSV. Charts become a table of their values, since text cannot show a picture. */
export function renderText(spec: DocumentSpec): string {
  if (spec.kind === "csv") return csvOf(spec);
  const markdown = spec.kind === "md";
  const parts = [markdown ? `# ${spec.title}` : `${spec.title}\n${"=".repeat(spec.title.length)}`];
  for (const b of flowBlocks(spec)) parts.push(markdown ? mdBlock(b) : txtBlock(b));
  return `${parts.join("\n\n")}\n`;
}

function csvCell(v: Cell): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // keep spreadsheets from reading a cell as a formula
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvOf(spec: DocumentSpec): string {
  const first = spec.sheets?.[0];
  const table: Table | undefined = first
    ? { columns: first.columns ?? [], rows: first.rows }
    : (() => {
        const t = flowBlocks(spec).find((b) => b.type === "table");
        return t?.type === "table" ? { columns: t.columns, rows: t.rows } : undefined;
      })();
  const lines = table
    ? [table.columns, ...table.rows].filter((r) => r.length)
    : flowBlocks(spec).map((b) => [b.type === "paragraph" || b.type === "heading" ? b.text : ""]);
  return `${lines.map((r) => r.map(csvCell).join(",")).join("\n")}\n`;
}

/** A chart's values as a table: one row per label, one column per series. */
export function chartTable(c: ChartSpec): Table {
  return {
    columns: ["", ...c.series.map((s) => s.name)],
    rows: c.labels.map((label, i) => [label, ...c.series.map((s) => s.values[i] ?? "")]),
  };
}

const mdCell = (v: Cell) => (v == null ? "" : String(v)).replace(/\|/g, "\\|").replace(/\n/g, " ");

function mdTable(t: Table): string {
  const head = t.columns.length ? t.columns : (t.rows[0] ?? []).map(() => "");
  const body = t.columns.length ? t.rows : t.rows.slice(1);
  const line = (cells: Cell[]) => `| ${cells.map(mdCell).join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...body.map(line)].join("\n");
}

function mdBlock(b: Block): string {
  switch (b.type) {
    case "heading":
      return `${"#".repeat((b.level ?? 1) + 1)} ${b.text}`;
    case "paragraph":
      return b.text;
    case "bullets":
      return b.items.map((i) => `- ${i}`).join("\n");
    case "table":
      return mdTable({ columns: b.columns, rows: b.rows });
    case "chart":
      return `**${b.chart.title ?? "Chart"}**\n\n${mdTable(chartTable(b.chart))}`;
  }
}

function txtBlock(b: Block): string {
  switch (b.type) {
    case "heading":
      return `${b.text}\n${"-".repeat(b.text.length)}`;
    case "paragraph":
      return b.text;
    case "bullets":
      return b.items.map((i) => `- ${i}`).join("\n");
    case "table":
      return [b.columns, ...b.rows]
        .map((r) => r.map((v) => (v == null ? "" : String(v))).join("\t"))
        .join("\n");
    case "chart":
      return [
        b.chart.title ?? "Chart",
        ...chartTable(b.chart).rows.map((r) => r.map((v) => String(v ?? "")).join(": ")),
      ].join("\n");
  }
}
