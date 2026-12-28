import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { exportFileName, uniqueExportName } from "./export-names.js";
import { renderDocument } from "./documents/render.js";
import { svgToPng } from "./documents/raster.js";
import type { Block } from "./documents/spec-blocks.js";

export type ExportFormat = "pdf" | "docx" | "xlsx" | "pptx" | "csv" | "html" | "png" | "svg";

const MIME: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv;charset=utf-8",
  html: "text/html;charset=utf-8",
  png: "image/png",
  svg: "image/svg+xml;charset=utf-8",
};

const SVG_RE = /<svg\b[\s\S]*?<\/svg>/i;
const FENCED_SVG_RE = /```svg\s*\r?\n([\s\S]*?)```/i;
const OPENUI_BAR_RE = /BarChart\(\s*(?:"([^"]*)"\s*,\s*)?\[([^\]]+)\]\s*,\s*\[([^\]]+)\]\s*\)/i;

function exportsDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "exports");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Extract the first SVG markup from explicit `svg`, inline `<svg>`, or fenced ```svg block. */
export function extractSvgFromContent(content: string, explicitSvg?: string): string {
  if (explicitSvg && SVG_RE.test(explicitSvg)) return explicitSvg.match(SVG_RE)![0];
  const fenced = FENCED_SVG_RE.exec(content);
  if (fenced && SVG_RE.test(fenced[1] ?? "")) return fenced[1]!.match(SVG_RE)![0];
  const inline = SVG_RE.exec(content);
  return inline ? inline[0] : "";
}

/** Normalize CSS variables / currentColor and ensure a dark-blue Iris backdrop when the SVG has none. */
function normalizeSvgForRaster(rawSvg: string): string {
  let svg = rawSvg.trim();
  if (!/\bxmlns=/.test(svg)) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  svg = svg
    .replace(/var\(--accent,\s*([^)]+)\)/g, "$1")
    .replace(/var\(--(?:bg|surface|panel)[^,]*,\s*([^)]+)\)/g, "$1")
    .replace(/var\([^,]+,\s*([^)]+)\)/g, "$1")
    .replace(/\bcurrentColor\b/g, "#e7eefc");
  const vb = /viewBox=["'][\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)["']/i.exec(svg);
  const fullBg =
    /<rect\b(?![^>]*\bx=["'](?!0["'])[0-9.-])[^>]*width=["']100%["'][^>]*fill=/i.test(
      svg.slice(0, 400),
    ) ||
    Boolean(
      vb &&
      new RegExp(
        `<rect\\b(?![^>]*\\bx=["'](?!0["'])[0-9.-])[^>]*width=["']${vb[1]!.replace(".", "\\.")}["'][^>]*height=["']${vb[2]!.replace(".", "\\.")}["'][^>]*fill=`,
        "i",
      ).test(svg.slice(0, 400)),
    );
  if (!fullBg) {
    svg = svg.replace(/(<svg\b[^>]*>)/i, '$1<rect width="100%" height="100%" fill="#0b1020"/>');
  }
  return svg;
}

/** Strip raw SVG/OpenUI code blocks when turning surrounding prose into document blocks. */
function stripVisualBlocks(content: string): string {
  return content
    .replace(/```svg\s*\r?\n[\s\S]*?```/gi, "")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
    .replace(/```openui\s*\r?\n[\s\S]*?```/gi, "")
    .trim();
}

/** Extract label/value rows from an OpenUI BarChart(...) or inline SVG text labels + numbers. */
export function extractChartTableRows(
  content: string,
  svg: string,
): { columns: string[]; rows: Array<(string | number)[]> } | null {
  const bar = OPENUI_BAR_RE.exec(content);
  if (bar) {
    const parseList = (raw: string) =>
      raw
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    const labels = parseList(bar[2] ?? "");
    const values = parseList(bar[3] ?? "").map((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : v;
    });
    if (labels.length && values.length) {
      return {
        columns: ["Label", bar[1]?.trim() || "Value"],
        rows: labels.map((l, i) => [l, values[i] ?? ""]),
      };
    }
  }
  if (!svg) return null;
  // Pair adjacent SVG <text> nodes where the second looks like a number/percentage (common chart pattern).
  const texts = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)].map((m) =>
    (m[1] ?? "")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim(),
  );
  const rows: Array<(string | number)[]> = [];
  for (let i = 0; i + 1 < texts.length; i += 1) {
    const lbl = texts[i] ?? "";
    const val = texts[i + 1] ?? "";
    if (!lbl || lbl.length > 60) continue;
    if (/^-?\$?[\d,]+(?:\.\d+)?%?$/.test(val) && !/^-?\$?[\d,]+(?:\.\d+)?%?$/.test(lbl)) {
      const num = Number(val.replace(/[$,%]/g, ""));
      rows.push([lbl, val.includes("%") ? val : Number.isFinite(num) ? num : val]);
      i += 1;
    }
  }
  return rows.length ? { columns: ["Category", "Value"], rows } : null;
}

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toCsv(md: string, svg = ""): string {
  const tableRows: string[][] = [];
  for (const line of stripVisualBlocks(md).split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("|") || /^\|[\s|:-]+\|$/.test(t)) continue;
    tableRows.push(
      t
        .slice(1, -1)
        .split("|")
        .map((c) => csvCell(c.trim())),
    );
  }
  if (tableRows.length) return tableRows.map((r) => r.join(",")).join("\n");
  const chart = extractChartTableRows(md, svg);
  if (chart) {
    return [
      chart.columns.map(csvCell).join(","),
      ...chart.rows.map((r) => r.map(csvCell).join(",")),
    ].join("\n");
  }
  return (
    "line,content\n" +
    stripVisualBlocks(md)
      .split(/\r?\n/)
      .map((l, i) => `${i + 1},${csvCell(l)}`)
      .join("\n")
  );
}

function toHtml(title: string, md: string, svg = ""): string {
  const esc = (s: string) =>
    s.replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] || c,
    );
  const prose = stripVisualBlocks(md);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:860px;margin:32px auto;padding:24px 20px;line-height:1.55;background:#0b1020;color:#e7eefc}.chart{margin:16px 0;padding:12px;border-radius:10px;background:#0b1020;text-align:center}.chart svg{max-width:100%;height:auto}</style></head><body><h1>${esc(title)}</h1>${svg ? `<div class="chart">${svg}</div>` : ""}<pre style="white-space:pre-wrap;font-family:inherit;background:none;padding:0;color:#e7eefc">${esc(prose)}</pre></body></html>`;
}

/** Build a PDF embedding an optional chart PNG plus clean markdown blocks. */
async function renderPdfWithSvg(
  title: string,
  blocks: Block[],
  png: Buffer | null,
): Promise<Buffer> {
  if (!png) return renderDocument({ kind: "pdf", title, blocks });
  const PDFDocument = (await import("pdfkit")).default;
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 50,
      info: { Title: title, Creator: "Iris" },
    });
    const paintBg = () => {
      doc.save().rect(0, 0, doc.page.width, doc.page.height).fill("#0b1020").restore();
      doc.fillColor("#e7eefc");
    };
    paintBg();
    doc.on("pageAdded", paintBg);
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const w = doc.page.width - 100;
    doc.font("Helvetica-Bold").fontSize(20).text(title, 50, 50, { width: w });
    doc.moveDown(0.5);
    doc.image(png, 50, doc.y, { fit: [w, 320] });
    doc.y += 335;
    for (const b of blocks) {
      if (doc.y > doc.page.height - 80) doc.addPage();
      if (b.type === "heading") {
        doc
          .font("Helvetica-Bold")
          .fontSize(b.level === 1 ? 15 : 13)
          .text(b.text, 50, doc.y, { width: w });
        doc.moveDown(0.3);
      } else if (b.type === "paragraph") {
        doc.font("Helvetica").fontSize(10.5).text(b.text, 50, doc.y, { width: w });
        doc.moveDown(0.4);
      } else if (b.type === "bullets") {
        for (const item of b.items)
          doc
            .font("Helvetica")
            .fontSize(10.5)
            .text(`•  ${item}`, 58, doc.y, { width: w - 8 });
        doc.moveDown(0.4);
      } else if (b.type === "table") {
        const colW = w / Math.max(1, b.columns.length);
        const all = [b.columns, ...b.rows];
        for (const [idx, row] of all.entries()) {
          if (doc.y > doc.page.height - 60) doc.addPage();
          doc.font(idx === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(9);
          const y = doc.y;
          row.forEach((cell, c) =>
            doc.text(String(cell ?? ""), 50 + c * colW + 4, y + 3, { width: colW - 8 }),
          );
          doc.y = y + 18;
        }
        doc.moveDown(0.4);
      }
    }
    doc.end();
  });
}

/** Build a 16:9 PPTX embedding an optional chart PNG plus clean summary slides. */
async function renderPptxWithSvg(
  title: string,
  blocks: Block[],
  png: Buffer | null,
): Promise<Buffer> {
  if (!png) {
    return renderDocument({
      kind: "pptx",
      title,
      slides: [{ title, blocks: blocks.slice(0, 20) }],
    });
  }
  const PptxModule = (await import("pptxgenjs")).default;
  const PptxGenJS = PptxModule as unknown as typeof import("pptxgenjs").default;
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";
  pres.title = title;
  pres.author = "Iris";
  const cover = pres.addSlide();
  cover.background = { color: "0B1020" };
  cover.addText(title, {
    x: 0.8,
    y: 0.35,
    w: 11.7,
    h: 0.7,
    fontSize: 28,
    bold: true,
    color: "E7EEFC",
  });
  cover.addImage({
    data: `image/png;base64,${png.toString("base64")}`,
    x: 0.8,
    y: 1.2,
    w: 11.7,
    h: 5.7,
    sizing: { type: "contain", w: 11.7, h: 5.7 },
  });
  const textItems = blocks.flatMap((b) =>
    b.type === "bullets"
      ? b.items.slice(0, 12).map((t) => ({ text: t, options: { bullet: true, breakLine: true } }))
      : b.type === "paragraph"
        ? [{ text: b.text.slice(0, 400), options: { breakLine: true } }]
        : [],
  );
  if (textItems.length) {
    const s2 = pres.addSlide();
    s2.background = { color: "0B1020" };
    s2.addText("Key Takeaways", {
      x: 0.7,
      y: 0.35,
      w: 11.8,
      h: 0.7,
      fontSize: 26,
      bold: true,
      color: "E7EEFC",
    });
    s2.addText(textItems.slice(0, 10), {
      x: 0.7,
      y: 1.2,
      w: 11.8,
      h: 5.4,
      fontSize: 16,
      valign: "top",
      color: "CBD5E1",
    });
  }
  const out = await pres.write({ outputType: "nodebuffer" });
  return Buffer.from(out as Uint8Array);
}

/** Build an XLSX workbook with extracted chart/table data plus optional embedded chart PNG. */
async function renderXlsxWithSvg(
  title: string,
  content: string,
  svg: string,
  png: Buffer | null,
): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Iris";
  wb.title = title;
  const ws = wb.addWorksheet("Data");
  const blocks = markdownToBlocks(stripVisualBlocks(content));
  const tableBlock = blocks.find((b): b is Extract<Block, { type: "table" }> => b.type === "table");
  const chartData = tableBlock
    ? { columns: tableBlock.columns, rows: tableBlock.rows }
    : extractChartTableRows(content, svg);
  if (chartData) {
    const header = ws.addRow(chartData.columns);
    header.font = { bold: true, color: { argb: "FFE7EEFC" } };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF15203B" } };
    for (const row of chartData.rows) ws.addRow(row);
    chartData.columns.forEach((_, idx) => {
      ws.getColumn(idx + 1).width = idx === 0 ? 28 : 16;
    });
  } else {
    for (const r of stripVisualBlocks(content).split(/\r?\n/)) {
      if (r.trim()) ws.addRow([r.slice(0, 2000)]);
    }
    ws.getColumn(1).width = 64;
  }
  if (png) {
    const imgId = wb.addImage({ base64: png.toString("base64"), extension: "png" });
    ws.addImage(imgId, {
      tl: { col: (chartData?.columns.length ?? 1) + 1, row: 1 },
      ext: { width: 640, height: 400 },
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Export markdown/text/chart/table reply into PDF, DOCX, XLSX, PPTX, CSV, HTML, PNG, or SVG. */
export async function exportReplyArtifact(opts: {
  format: ExportFormat;
  title?: string | undefined;
  content: string;
  svg?: string | undefined;
}): Promise<{ ok: boolean; fileName: string; mime: string; dataBase64: string; error?: string }> {
  const fmt = opts.format;
  const safeBase =
    (opts.title || "iris-export")
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "iris-export";
  const dir = exportsDir();
  const fileName = uniqueExportName(exportFileName(`${safeBase}.${fmt}`), (n) =>
    existsSync(join(dir, n)),
  );
  const outPath = join(dir, fileName);
  const content = String(opts.content || "");
  const rawSvg = extractSvgFromContent(content, opts.svg);
  const cleanSvg = rawSvg ? normalizeSvgForRaster(rawSvg) : "";

  if (fmt === "svg") {
    if (!cleanSvg) {
      return {
        ok: false,
        fileName,
        mime: MIME.svg,
        dataBase64: "",
        error: "No SVG chart found in this reply.",
      };
    }
    const buf = Buffer.from(cleanSvg, "utf8");
    writeFileSync(outPath, buf);
    return { ok: true, fileName, mime: MIME.svg, dataBase64: buf.toString("base64") };
  }
  if (fmt === "png") {
    if (!cleanSvg) {
      return {
        ok: false,
        fileName,
        mime: MIME.png,
        dataBase64: "",
        error: "No chart found to render as PNG.",
      };
    }
    try {
      const buf = await svgToPng(cleanSvg, 1600);
      writeFileSync(outPath, buf);
      return { ok: true, fileName, mime: MIME.png, dataBase64: buf.toString("base64") };
    } catch (err) {
      return {
        ok: false,
        fileName,
        mime: MIME.png,
        dataBase64: "",
        error: `PNG render failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
  if (fmt === "csv") {
    const buf = Buffer.from(toCsv(content, cleanSvg), "utf8");
    writeFileSync(outPath, buf);
    return { ok: true, fileName, mime: MIME.csv, dataBase64: buf.toString("base64") };
  }
  if (fmt === "html") {
    const buf = Buffer.from(toHtml(opts.title || "Iris Export", content, cleanSvg), "utf8");
    writeFileSync(outPath, buf);
    return { ok: true, fileName, mime: MIME.html, dataBase64: buf.toString("base64") };
  }

  const title = (opts.title || "Iris Export").slice(0, 200);
  const png = cleanSvg ? await svgToPng(cleanSvg, 1600).catch(() => null) : null;
  try {
    const blocks = markdownToBlocks(stripVisualBlocks(content));
    const bytes =
      fmt === "pdf"
        ? await renderPdfWithSvg(title, blocks, png)
        : fmt === "pptx"
          ? await renderPptxWithSvg(title, blocks, png)
          : fmt === "xlsx"
            ? await renderXlsxWithSvg(title, content, cleanSvg, png)
            : await renderDocument({ kind: fmt, title, blocks });
    writeFileSync(outPath, bytes);
    return { ok: true, fileName, mime: MIME[fmt], dataBase64: bytes.toString("base64") };
  } catch {
    /* fall through to Python fallback with piped stdin */
  }

  const pyScripts: Record<"pdf" | "docx" | "xlsx" | "pptx", string> = {
    pdf: "import sys; from reportlab.lib.pagesizes import letter; from reportlab.pdfgen import canvas; c=canvas.Canvas(sys.argv[1],pagesize=letter); y=750\nfor line in sys.stdin.read().splitlines():\n if y<50: c.showPage(); y=750\n c.drawString(40,y,line[:100]); y-=14\nc.save()",
    docx: "import sys, docx; d=docx.Document(); d.add_heading(sys.argv[2],0)\nfor line in sys.stdin.read().splitlines(): d.add_paragraph(line)\nd.save(sys.argv[1])",
    xlsx: "import sys, openpyxl; wb=openpyxl.Workbook(); ws=wb.active; ws.title='Export'\nfor r in sys.stdin.read().splitlines(): ws.append([c.strip() for c in r.strip('|').split('|')] if '|' in r else [r])\nwb.save(sys.argv[1])",
    pptx: "import sys, pptx; p=pptx.Presentation(); s=p.slides.add_slide(p.slide_layouts[1]); s.shapes.title.text=sys.argv[2]; s.placeholders[1].text=sys.stdin.read()[:2500]; p.save(sys.argv[1])",
  };
  try {
    await runPythonWithStdin(["-c", pyScripts[fmt], outPath, title], stripVisualBlocks(content));
    const buf = readFileSync(outPath);
    return { ok: true, fileName, mime: MIME[fmt], dataBase64: buf.toString("base64") };
  } catch (err) {
    return {
      ok: false,
      fileName,
      mime: MIME[fmt],
      dataBase64: "",
      error:
        `Export ${fmt} requires Python package (${err instanceof Error ? err.message : String(err)})`.slice(
          0,
          220,
        ),
    };
  }
}

function markdownToBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  const lines = content.split(/\r?\n/);
  let bullets: string[] = [];
  const flushBullets = () => {
    if (bullets.length) {
      blocks.push({ type: "bullets", items: bullets.slice(0, 200) });
      bullets = [];
    }
  };
  for (let i = 0; i < lines.length && blocks.length < 195; i += 1) {
    const raw = lines[i] ?? "";
    const line = raw.trim();
    if (!line) {
      flushBullets();
      continue;
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(line);
    if (h) {
      flushBullets();
      blocks.push({ type: "heading", level: h[1]!.length as 1 | 2 | 3, text: h[2]!.slice(0, 300) });
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      bullets.push(line.replace(/^[-*+]\s+/, "").slice(0, 1000));
      continue;
    }
    if (line.includes("|") && (lines[i + 1] ?? "").includes("---")) {
      flushBullets();
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim().slice(0, 2000));
      const columns = splitRow(line).slice(0, 30);
      i += 1;
      const rows: string[][] = [];
      while (i + 1 < lines.length && (lines[i + 1] ?? "").includes("|") && rows.length < 500) {
        i += 1;
        rows.push(splitRow(lines[i]!).slice(0, columns.length));
      }
      if (columns.length) blocks.push({ type: "table", columns, rows });
      continue;
    }
    flushBullets();
    blocks.push({ type: "paragraph", text: raw.slice(0, 8000) });
  }
  flushBullets();
  return blocks.length ? blocks : [{ type: "paragraph", text: "(empty)" }];
}

function runPythonWithStdin(args: string[], input: string, timeoutMs = 15_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const py = process.platform === "win32" ? "python" : "python3";
    const child = spawn(py, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("timed out"));
    }, timeoutMs);
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `exit ${code}`));
    });
    child.stdin?.end(input, "utf8");
  });
}
