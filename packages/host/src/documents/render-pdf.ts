import PDFDocument from "pdfkit";
import { chartSvg } from "./chart-svg.js";
import { flowBlocks } from "./flatten.js";
import { svgToPng } from "./raster.js";
import type { Block, Cell } from "./spec-blocks.js";
import type { DocumentSpec } from "./spec.js";

const MARGIN = 50;
const CHART_ASPECT = 700 / 1200;

/** A PDF of the blocks in order. Tables are drawn as rows, charts as PNG pictures. */
export async function renderPdf(spec: DocumentSpec): Promise<Buffer> {
  const blocks = flowBlocks(spec);
  const charts = new Map<Block, Buffer>();
  for (const b of blocks) {
    if (b.type === "chart") charts.set(b, await svgToPng(chartSvg(b.chart), 1200));
  }
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      info: { Title: spec.title, Creator: "Iris" },
    });
    const paintBg = () => {
      doc.save().rect(0, 0, doc.page.width, doc.page.height).fill("#0b1020").restore();
      doc.fillColor("#e7eefc");
    };
    paintBg();
    doc.on("pageAdded", paintBg);
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc
      .font("Helvetica-Bold")
      .fontSize(22)
      .text(spec.title, MARGIN, MARGIN, { width: contentWidth(doc) });
    doc.moveDown(0.5);
    for (const b of blocks) drawBlock(doc, b, charts.get(b));
    doc.end();
  });
}

type Doc = PDFKit.PDFDocument;

const contentWidth = (doc: Doc) => doc.page.width - 2 * MARGIN;

/** Starts a new page when the next piece would not fit on this one. */
function room(doc: Doc, need: number): void {
  if (doc.y + need > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

function drawBlock(doc: Doc, b: Block, png: Buffer | undefined): void {
  const w = contentWidth(doc);
  switch (b.type) {
    case "heading": {
      const size = [20, 16, 13][(b.level ?? 1) - 1] ?? 20;
      room(doc, size + 16);
      doc.font("Helvetica-Bold").fontSize(size).text(b.text, MARGIN, doc.y, { width: w });
      doc.moveDown(0.4);
      return;
    }
    case "paragraph":
      doc.font("Helvetica").fontSize(11).text(b.text, MARGIN, doc.y, { width: w });
      doc.moveDown(0.5);
      return;
    case "bullets":
      for (const item of b.items) {
        doc
          .font("Helvetica")
          .fontSize(11)
          .text(`•  ${item}`, MARGIN + 8, doc.y, { width: w - 8 });
      }
      doc.moveDown(0.5);
      return;
    case "table":
      drawTable(doc, b.columns, b.rows);
      return;
    case "chart":
      if (png) {
        const h = w * CHART_ASPECT;
        room(doc, h + 12);
        doc.image(png, MARGIN, doc.y, { fit: [w, h] });
        doc.y += h + 12;
      }
      return;
  }
}

function drawTable(doc: Doc, columns: string[], rows: Cell[][]): void {
  const cols = Math.max(columns.length, ...rows.map((r) => r.length), 1);
  const w = contentWidth(doc);
  const colW = w / cols;
  const lines: Cell[][] = columns.length ? [columns, ...rows] : rows;
  lines.forEach((line, i) => {
    const bold = i === 0 && columns.length > 0;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9);
    const texts = Array.from({ length: cols }, (_, c) => {
      const v = line[c];
      return v == null ? "" : String(v);
    });
    const h = Math.max(12, ...texts.map((t) => doc.heightOfString(t, { width: colW - 8 }))) + 8;
    room(doc, h);
    const y = doc.y;
    texts.forEach((t, c) => doc.text(t, MARGIN + c * colW + 4, y + 4, { width: colW - 8 }));
    doc
      .moveTo(MARGIN, y + h)
      .lineTo(MARGIN + w, y + h)
      .strokeColor("#24314f")
      .stroke();
    doc.y = y + h;
  });
  doc.moveDown(0.5);
}
