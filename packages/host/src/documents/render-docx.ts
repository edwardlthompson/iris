import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { chartSvg } from "./chart-svg.js";
import { flowBlocks } from "./flatten.js";
import { svgToPng } from "./raster.js";
import type { Block, Cell } from "./spec-blocks.js";
import type { DocumentSpec } from "./spec.js";

const LEVELS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];

/** A Word document: a title, then the blocks in order. Charts are embedded as PNG pictures. */
export async function renderDocx(spec: DocumentSpec): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({ text: spec.title, heading: HeadingLevel.TITLE }),
  ];
  for (const block of flowBlocks(spec)) children.push(...(await docxBlock(block)));
  const doc = new Document({ creator: "Iris", title: spec.title, sections: [{ children }] });
  return Packer.toBuffer(doc);
}

async function docxBlock(b: Block): Promise<Array<Paragraph | Table>> {
  switch (b.type) {
    case "heading":
      return [
        new Paragraph({
          text: b.text,
          heading: LEVELS[(b.level ?? 1) - 1] ?? HeadingLevel.HEADING_1,
        }),
      ];
    case "paragraph":
      return [new Paragraph({ text: b.text })];
    case "bullets":
      return b.items.map((item) => new Paragraph({ text: item, bullet: { level: 0 } }));
    case "table":
      return [tableOf(b.columns, b.rows)];
    case "chart": {
      const png = await svgToPng(chartSvg(b.chart), 1200);
      return [
        new Paragraph({
          children: [
            new ImageRun({ type: "png", data: png, transformation: { width: 600, height: 350 } }),
          ],
        }),
      ];
    }
  }
}

function tableOf(columns: string[], rows: Cell[][]): Table {
  const cell = (text: string, bold: boolean) =>
    new TableCell({ children: [new Paragraph({ children: [new TextRun({ text, bold })] })] });
  const header = columns.length
    ? [new TableRow({ tableHeader: true, children: columns.map((c) => cell(c, true)) })]
    : [];
  const body = rows.map(
    (r) => new TableRow({ children: r.map((v) => cell(v == null ? "" : String(v), false)) }),
  );
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [...header, ...body],
  });
}
