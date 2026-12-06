import type { Block } from "./spec-blocks.js";
import type { DocumentSpec, SheetSpec, SlideSpec } from "./spec.js";

/** The whole document as one flow of blocks. Spreadsheets and decks are unrolled into headings, tables and charts. */
export function flowBlocks(spec: DocumentSpec): Block[] {
  if (spec.blocks?.length) return spec.blocks;
  const out: Block[] = [];
  for (const sheet of spec.sheets ?? []) {
    out.push({ type: "heading", text: sheet.name, level: 2 });
    const columns = sheet.columns ?? [];
    if (columns.length || sheet.rows.length) {
      out.push({ type: "table", columns, rows: sheet.rows });
    }
    for (const chart of sheet.charts ?? []) out.push({ type: "chart", chart });
  }
  for (const slide of spec.slides ?? []) {
    out.push({ type: "heading", text: slide.title, level: 2 });
    out.push(...(slide.blocks ?? []));
  }
  return out;
}

const FORBIDDEN_IN_SHEET_NAME = /[\\/?*[\]:]/g;

/** A sheet name Excel accepts: no reserved characters, at most 31, unique (case ignored). */
function sheetName(base: string, taken: string[]): string {
  const clean = base.replace(FORBIDDEN_IN_SHEET_NAME, " ").trim().slice(0, 31) || "Sheet";
  const used = new Set(taken.map((t) => t.toLowerCase()));
  let name = clean;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) {
    const suffix = ` ${n}`;
    name = clean.slice(0, 31 - suffix.length) + suffix;
  }
  return name;
}

/** Spreadsheet sheets: the given sheets, or one per table in the blocks, with the text gathered on a Notes sheet. */
export function sheetsFor(spec: DocumentSpec): SheetSpec[] {
  if (spec.sheets?.length) return spec.sheets;
  const sheets: SheetSpec[] = [];
  const notes: SheetSpec["rows"] = [];
  let heading = "";
  for (const b of spec.blocks ?? []) {
    if (b.type === "heading") {
      heading = b.text;
      notes.push([b.text]);
    } else if (b.type === "paragraph") {
      notes.push([b.text]);
    } else if (b.type === "bullets") {
      for (const item of b.items) notes.push([`• ${item}`]);
    } else if (b.type === "table") {
      const base = heading || `Table ${sheets.length + 1}`;
      sheets.push({
        name: sheetName(
          base,
          sheets.map((s) => s.name),
        ),
        columns: b.columns,
        rows: b.rows,
        charts: [],
      });
      heading = "";
    } else {
      const last = sheets[sheets.length - 1];
      if (last) last.charts = [...(last.charts ?? []), b.chart];
      else sheets.push({ name: "Charts", rows: [], charts: [b.chart] });
    }
  }
  if (notes.length)
    sheets.unshift({
      name: sheetName(
        "Notes",
        sheets.map((s) => s.name),
      ),
      rows: notes,
    });
  return sheets.length ? sheets : [{ name: "Sheet1", rows: [] }];
}

/** Deck slides: the given slides, or one per level-1 or level-2 heading in the blocks. */
export function slidesFor(spec: DocumentSpec): SlideSpec[] {
  if (spec.slides?.length) return spec.slides;
  const slides: SlideSpec[] = [];
  let current: SlideSpec | undefined;
  for (const b of spec.blocks?.length ? spec.blocks : flowBlocks(spec)) {
    if (b.type === "heading" && (b.level ?? 1) <= 2) {
      current = { title: b.text, blocks: [] };
      slides.push(current);
    } else {
      if (!current) {
        current = { title: spec.title, blocks: [] };
        slides.push(current);
      }
      current.blocks = [...(current.blocks ?? []), b];
    }
  }
  return slides;
}
