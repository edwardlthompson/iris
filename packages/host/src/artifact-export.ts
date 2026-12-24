import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { exportFileName, uniqueExportName } from "./export-names.js";
import { renderDocument } from "./documents/render.js";
import type { Block } from "./documents/spec-blocks.js";

export type ExportFormat = "pdf" | "docx" | "xlsx" | "pptx" | "csv" | "html";

const MIME: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv;charset=utf-8",
  html: "text/html;charset=utf-8",
};

function exportsDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "exports");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function toCsv(md: string): string {
  const rows: string[][] = [];
  for (const line of md.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("|") || /^\|[\s:-]+\|$/.test(t.replace(/\|/g, "|"))) continue;
    if (/^\|[\s|:-]+\|$/.test(t)) continue;
    rows.push(
      t
        .slice(1, -1)
        .split("|")
        .map((c) => `"${c.trim().replace(/"/g, '""')}"`),
    );
  }
  if (rows.length) return rows.map((r) => r.join(",")).join("\n");
  return (
    "line,content\n" +
    md
      .split(/\r?\n/)
      .map((l, i) => `${i + 1},"${l.replace(/"/g, '""')}"`)
      .join("\n")
  );
}

function toHtml(title: string, md: string): string {
  const esc = (s: string) =>
    s.replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] || c,
    );
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:860px;margin:32px auto;padding:0 16px;line-height:1.55;color:#111}pre{background:#f4f6f8;padding:12px;border-radius:8px;overflow:auto}</style></head><body><h1>${esc(title)}</h1><pre style="white-space:pre-wrap;font-family:inherit;background:none;padding:0">${esc(md)}</pre></body></html>`;
}

/** Export markdown/text reply into PDF, DOCX, XLSX, PPTX, CSV, or HTML and return base64 bytes. */
export async function exportReplyArtifact(opts: {
  format: ExportFormat;
  title?: string | undefined;
  content: string;
}): Promise<{ ok: boolean; fileName: string; mime: string; dataBase64: string; error?: string }> {
  const fmt = opts.format;
  const safeBase =
    (opts.title || "iris-export").replace(/[^a-z0-9_-]+/gi, "-").slice(0, 48) || "iris-export";
  const dir = exportsDir();
  const fileName = uniqueExportName(exportFileName(`${safeBase}.${fmt}`), (n) =>
    existsSync(join(dir, n)),
  );
  const outPath = join(dir, fileName);
  const content = String(opts.content || "");

  if (fmt === "csv") {
    const buf = Buffer.from(toCsv(content), "utf8");
    writeFileSync(outPath, buf);
    return { ok: true, fileName, mime: MIME.csv, dataBase64: buf.toString("base64") };
  }
  if (fmt === "html") {
    const buf = Buffer.from(toHtml(opts.title || "Iris Export", content), "utf8");
    writeFileSync(outPath, buf);
    return { ok: true, fileName, mime: MIME.html, dataBase64: buf.toString("base64") };
  }

  const title = (opts.title || "Iris Export").slice(0, 200);
  try {
    const blocks = markdownToBlocks(content);
    const bytes = await renderDocument(
      fmt === "xlsx"
        ? {
            kind: "xlsx",
            title,
            sheets: [
              {
                name: "Export",
                rows: content.split(/\r?\n/).map((r) =>
                  r.includes("|")
                    ? r
                        .trim()
                        .replace(/^\|/, "")
                        .replace(/\|$/, "")
                        .split("|")
                        .map((c) => c.trim().slice(0, 2000))
                    : [r.slice(0, 2000)],
                ),
              },
            ],
          }
        : fmt === "pptx"
          ? {
              kind: "pptx",
              title,
              slides: [{ title, blocks: blocks.slice(0, 20) }],
            }
          : { kind: fmt, title, blocks },
    );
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
    await runPythonWithStdin(["-c", pyScripts[fmt], outPath, title], content);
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
      blocks.push({
        type: "heading",
        level: h[1]!.length as 1 | 2 | 3,
        text: h[2]!.slice(0, 300),
      });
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
