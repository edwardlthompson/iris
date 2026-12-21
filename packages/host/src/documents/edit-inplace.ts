import { readFileSync, writeFileSync } from "node:fs";
import ExcelJS from "exceljs";
import JSZip from "jszip";

function xmlEscape(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Edit an existing XLSX workbook in place (preserves existing sheets, formulas, and styles) (B-016). */
export async function editXlsxInPlace(
  filePath: string,
  ops: {
    sheetName?: string;
    setCells?: Record<string, string | number | boolean | null>;
    appendRows?: Array<Array<string | number | boolean | null>>;
  },
): Promise<{ ok: boolean; sheet: string; updatedCells: number; appendedRows: number }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws =
    (ops.sheetName ? wb.getWorksheet(ops.sheetName) : undefined) ||
    wb.worksheets[0] ||
    wb.addWorksheet(ops.sheetName || "Sheet1");
  let updatedCells = 0;
  for (const [addr, val] of Object.entries(ops.setCells || {})) {
    const cell = ws.getCell(addr);
    cell.value = val;
    updatedCells += 1;
  }
  let appendedRows = 0;
  for (const row of ops.appendRows || []) {
    ws.addRow(row);
    appendedRows += 1;
  }
  await wb.xlsx.writeFile(filePath);
  return { ok: true, sheet: ws.name, updatedCells, appendedRows };
}

/** Append paragraphs to an existing DOCX file in place via XML patching (preserves styles/relations) (B-016). */
export async function appendDocxParagraphsInPlace(
  filePath: string,
  paragraphs: string[],
): Promise<{ ok: boolean; appended: number }> {
  const buf = readFileSync(filePath);
  const zip = await JSZip.loadAsync(buf);
  const docEntry = zip.file("word/document.xml");
  if (!docEntry) {
    throw new Error("Invalid DOCX: missing word/document.xml");
  }
  let xml = await docEntry.async("string");
  const additions = paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(p)}</w:t></w:r></w:p>`)
    .join("");
  const sectIdx = xml.lastIndexOf("<w:sectPr");
  if (sectIdx >= 0) {
    xml = xml.slice(0, sectIdx) + additions + xml.slice(sectIdx);
  } else {
    xml = xml.replace(/<\/w:body>/, `${additions}</w:body>`);
  }
  zip.file("word/document.xml", xml);
  const next = await zip.generateAsync({ type: "nodebuffer" });
  writeFileSync(filePath, next);
  return { ok: true, appended: paragraphs.length };
}

/** Append text runs to an existing PPTX slide in place via XML patching (preserves themes & notes) (B-016). */
export async function appendPptxSlideTextInPlace(
  filePath: string,
  slideNumber: number,
  lines: string[],
): Promise<{ ok: boolean; slide: string; appended: number }> {
  const buf = readFileSync(filePath);
  const zip = await JSZip.loadAsync(buf);
  const entryPath = `ppt/slides/slide${Math.max(1, Math.floor(slideNumber))}.xml`;
  const slideEntry = zip.file(entryPath);
  if (!slideEntry) throw new Error(`Slide not found: ${entryPath}`);
  let xml = await slideEntry.async("string");
  const paras = lines
    .map(
      (ln) =>
        `<a:p xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:r><a:t>${xmlEscape(ln)}</a:t></a:r></a:p>`,
    )
    .join("");
  const endTx = xml.lastIndexOf("</p:txBody>");
  if (endTx >= 0) {
    xml = xml.slice(0, endTx) + paras + xml.slice(endTx);
  } else {
    xml = xml.replace(
      /<\/p:spTree>/,
      `<p:sp><p:txBody><a:bodyPr/>${paras}</p:txBody></p:sp></p:spTree>`,
    );
  }
  zip.file(entryPath, xml);
  writeFileSync(filePath, await zip.generateAsync({ type: "nodebuffer" }));
  return { ok: true, slide: entryPath, appended: lines.length };
}

/** Add a PDF metadata note / annotation in place via pypdf when installed (B-016). */
export async function appendPdfNoteInPlace(
  filePath: string,
  note: string,
): Promise<{ ok: boolean; error?: string }> {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);
  const py = [
    "import sys",
    "from pypdf import PdfReader, PdfWriter",
    "r = PdfReader(sys.argv[1]); w = PdfWriter()",
    "for p in r.pages: w.add_page(p)",
    "meta = dict(r.metadata or {}); meta['/Subject'] = (str(meta.get('/Subject','')) + ' ' + sys.argv[2]).strip()",
    "w.add_metadata(meta)",
    "with open(sys.argv[1], 'wb') as f: w.write(f)",
    "print('OK')",
  ].join("\n");
  for (const exe of process.platform === "win32" ? ["python", "python3"] : ["python3", "python"]) {
    try {
      const { stdout } = await execFileAsync(exe, ["-c", py, filePath, note.slice(0, 500)], {
        windowsHide: true,
        timeout: 12_000,
      });
      if (stdout.includes("OK")) return { ok: true };
    } catch {
      /* try next */
    }
  }
  return { ok: false, error: "pypdf not available for in-place PDF editing." };
}
