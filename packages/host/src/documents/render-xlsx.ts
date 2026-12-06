import ExcelJS from "exceljs";
import { chartSvg } from "./chart-svg.js";
import { sheetsFor } from "./flatten.js";
import { svgToPng } from "./raster.js";
import type { DocumentSpec } from "./spec.js";

const CHART_ROWS = 22;

/** A spreadsheet with one sheet per table. Charts sit to the right of their table, as images. */
export async function renderXlsx(spec: DocumentSpec): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Iris";
  wb.title = spec.title;
  for (const sheet of sheetsFor(spec)) {
    const ws = wb.addWorksheet(sheet.name);
    const columns = sheet.columns ?? [];
    if (columns.length) {
      const header = ws.addRow(columns);
      header.font = { bold: true };
      header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF9" } };
    }
    for (const row of sheet.rows) ws.addRow(row);
    const width = Math.max(columns.length, ...sheet.rows.map((r) => r.length), 1);
    for (let c = 1; c <= width; c += 1) ws.getColumn(c).width = 18;
    let top = 1;
    for (const chart of sheet.charts ?? []) {
      const png = await svgToPng(chartSvg(chart), 1200);
      const imageId = wb.addImage({ base64: png.toString("base64"), extension: "png" });
      ws.addImage(imageId, { tl: { col: width + 1, row: top }, ext: { width: 640, height: 373 } });
      top += CHART_ROWS;
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
