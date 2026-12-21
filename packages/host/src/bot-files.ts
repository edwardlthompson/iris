import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, watch } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { botFilesDir } from "./bot-memory.js";
import { readBotThread } from "./bot-threads.js";
import { readBotDocument } from "./documents/serve.js";

export type BotFileEntry = {
  id: string;
  name: string;
  relPath: string;
  kind: "workspace" | "document";
  docId?: string;
  ext: string;
  bytes: number;
  updatedAt: number;
};

export type BotFileView =
  | {
      ok: true;
      filename: string;
      ext: string;
      mime: string;
      bytes: number;
      base64: string;
      text?: string;
      htmlPreview?: string;
    }
  | { ok: false; error: string };

const MAX_LIST = 1000;
const MAX_VIEW_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_CHARS = 300_000;

function mimeForExt(ext: string): string {
  switch (ext) {
    case "json":
      return "application/json";
    case "html":
    case "htm":
      return "text/html";
    case "md":
      return "text/markdown";
    case "csv":
      return "text/csv";
    case "pdf":
      return "application/pdf";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "svg":
      return "image/svg+xml";
    default:
      return "text/plain";
  }
}

function escHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

function walkWorkspace(root: string, dir: string, out: BotFileEntry[]): void {
  if (out.length >= MAX_LIST) return;
  let items: string[];
  try {
    items = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of items) {
    if (out.length >= MAX_LIST) break;
    if (name === "node_modules" || name === ".git" || name.startsWith(".")) continue;
    const full = join(dir, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkWorkspace(root, full, out);
      continue;
    }
    if (!st.isFile()) continue;
    const relPath = relative(root, full).replace(/\\/g, "/");
    const ext = extname(name).replace(/^\./, "").toLowerCase() || "txt";
    out.push({
      id: `ws:${relPath}`,
      name,
      relPath,
      kind: "workspace",
      ext,
      bytes: st.size,
      updatedAt: st.mtimeMs,
    });
  }
}

/** Lists all local workspace files and generated documents for one bot, newest first. */
export function listBotWorkspaceAndDocs(botId: string): BotFileEntry[] {
  const out: BotFileEntry[] = [];
  const wsDir = botFilesDir(botId);
  walkWorkspace(wsDir, wsDir, out);

  const docsDir = join(
    process.env.IRIS_HOME || join(homedir(), ".iris"),
    "documents",
    botId.replace(/[^A-Za-z0-9_-]/g, "_"),
  );
  if (existsSync(docsDir)) {
    const namesById = new Map<string, string>();
    for (const entry of readBotThread(botId, 1000)) {
      if (entry.role !== "bot" || !Array.isArray(entry.attachments)) continue;
      for (const att of entry.attachments) {
        if (att.id && att.filename) namesById.set(att.id, att.filename);
      }
    }
    let files: string[] = [];
    try {
      files = readdirSync(docsDir);
    } catch {
      files = [];
    }
    for (const f of files) {
      if (out.length >= MAX_LIST) break;
      const full = join(docsDir, f);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      const ext = extname(f).replace(/^\./, "").toLowerCase() || "bin";
      const docId = f.slice(0, f.length - (ext ? ext.length + 1 : 0));
      const friendly = namesById.get(docId) ?? f;
      out.push({
        id: `doc:${docId}`,
        name: friendly,
        relPath: f,
        kind: "document",
        docId,
        ext,
        bytes: st.size,
        updatedAt: st.mtimeMs,
      });
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

async function xlsxToHtml(bytes: Buffer): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  const sections: string[] = [];
  wb.eachSheet((sheet) => {
    const rows: string[] = [];
    sheet.eachRow((row, rowIdx) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell) => {
        const val = cell.text ?? String(cell.value ?? "");
        const tag = rowIdx === 1 ? "th" : "td";
        cells.push(`<${tag}>${escHtml(val)}</${tag}>`);
      });
      rows.push(`<tr>${cells.join("")}</tr>`);
    });
    sections.push(
      `<h3>${escHtml(sheet.name)}</h3><div class="bfTableWrap"><table>${rows.join("")}</table></div>`,
    );
  });
  return sections.join("") || "<p>(empty workbook)</p>";
}

async function docxToHtml(bytes: Buffer): Promise<{ html: string; text: string }> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) return { html: "<p>(empty document)</p>", text: "" };
  const paras = [...xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)].map((m) =>
    [...(m[1] ?? "").matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
      .map((t) =>
        (t[1] ?? "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'"),
      )
      .join(""),
  );
  const nonEmpty = paras.filter((p) => p.trim().length > 0);
  const html = nonEmpty.map((p) => `<p>${escHtml(p)}</p>`).join("") || "<p>(empty document)</p>";
  return { html, text: nonEmpty.join("\n\n") };
}

/** Reads one workspace file or generated document for inline desktop/Android viewing. */
export async function readBotFileForViewer(
  botId: string,
  req: { kind: "workspace" | "document"; path?: string; docId?: string },
): Promise<BotFileView> {
  let bytes: Buffer;
  let filename: string;
  let ext: string;
  let mime: string;

  if (req.kind === "document") {
    if (!req.docId) return { ok: false, error: "Missing document id." };
    const doc = readBotDocument(botId, req.docId);
    if (!doc.ok) return { ok: false, error: doc.error };
    bytes = doc.bytes;
    filename = doc.filename;
    ext = extname(filename).replace(/^\./, "").toLowerCase() || "bin";
    mime = doc.mime || mimeForExt(ext);
  } else {
    const rel = String(req.path || "").trim();
    if (!rel) return { ok: false, error: "Missing file path." };
    const root = resolve(botFilesDir(botId));
    const full = resolve(root, rel);
    if (full !== root && !full.startsWith(`${root}${process.platform === "win32" ? "\\" : "/"}`)) {
      return { ok: false, error: "Rejected: path escapes bot workspace." };
    }
    if (!existsSync(full)) return { ok: false, error: "File not found." };
    const st = statSync(full);
    if (!st.isFile()) return { ok: false, error: "Not a file." };
    if (st.size > MAX_VIEW_BYTES) return { ok: false, error: "File too large to preview (>8 MB)." };
    bytes = readFileSync(full);
    filename = basename(full);
    ext = extname(filename).replace(/^\./, "").toLowerCase() || "txt";
    mime = mimeForExt(ext);
  }

  if (bytes.length > MAX_VIEW_BYTES) {
    return { ok: false, error: "File too large to preview (>8 MB)." };
  }

  const base64 = bytes.toString("base64");
  const isText =
    mime.startsWith("text/") ||
    mime === "application/json" ||
    [
      "json",
      "md",
      "csv",
      "html",
      "htm",
      "txt",
      "js",
      "ts",
      "py",
      "yaml",
      "yml",
      "xml",
      "svg",
    ].includes(ext);
  const text = isText ? bytes.toString("utf8").slice(0, MAX_TEXT_CHARS) : undefined;

  let htmlPreview: string | undefined;
  try {
    if (ext === "xlsx") htmlPreview = await xlsxToHtml(bytes);
    else if (ext === "docx") {
      const parsed = await docxToHtml(bytes);
      htmlPreview = parsed.html;
    }
  } catch {
    // Fall back to download-only when parsing fails.
  }

  return {
    ok: true,
    filename,
    ext,
    mime,
    bytes: bytes.length,
    base64,
    ...(text !== undefined ? { text } : {}),
    ...(htmlPreview !== undefined ? { htmlPreview } : {}),
  };
}

/** Opens a bot workspace file or generated document in the host OS's default application. */
export function openBotFileInDefaultApp(
  botId: string,
  req: { kind: "workspace" | "document"; path?: string; docId?: string; resolveOnly?: boolean },
): { ok: true; filename: string; fullPath: string } | { ok: false; error: string } {
  let full: string;
  let filename: string;
  if (req.kind === "document") {
    if (!req.docId) return { ok: false, error: "Missing document id." };
    const doc = readBotDocument(botId, req.docId);
    if (!doc.ok) return { ok: false, error: doc.error };
    const docsDir = join(
      process.env.IRIS_HOME || join(homedir(), ".iris"),
      "documents",
      botId.replace(/[^A-Za-z0-9_-]/g, "_"),
    );
    const ext = extname(doc.filename).replace(/^\./, "").toLowerCase() || "bin";
    full = join(docsDir, `${req.docId}.${ext}`);
    if (!existsSync(full)) return { ok: false, error: "Document file not found on disk." };
    filename = doc.filename;
  } else {
    const rel = String(req.path || "").trim();
    if (!rel) return { ok: false, error: "Missing file path." };
    const root = resolve(botFilesDir(botId));
    full = resolve(root, rel);
    if (full !== root && !full.startsWith(`${root}${process.platform === "win32" ? "\\" : "/"}`)) {
      return { ok: false, error: "Rejected: path escapes bot workspace." };
    }
    if (!existsSync(full)) return { ok: false, error: "File not found." };
    filename = basename(full);
  }
  if (!req.resolveOnly) {
    if (process.platform === "win32") {
      spawn("rundll32.exe", ["url.dll,FileProtocolHandler", full], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [full], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [full], { detached: true, stdio: "ignore" }).unref();
    }
  }
  return { ok: true, filename, fullPath: full };
}

/** Delete a file inside a bot's local workspace directory safely (B-047). */
export function deleteBotWorkspaceFile(
  botId: string,
  relPath: string,
): { ok: true; deleted: string } | { ok: false; error: string } {
  const rel = String(relPath || "").trim();
  if (!rel) return { ok: false, error: "Missing file path." };
  const root = resolve(botFilesDir(botId));
  const full = resolve(root, rel);
  if (full === root || !full.startsWith(`${root}${process.platform === "win32" ? "\\" : "/"}`)) {
    return { ok: false, error: "Rejected: path escapes bot workspace." };
  }
  if (!existsSync(full)) return { ok: false, error: "File not found." };
  unlinkSync(full);
  return { ok: true, deleted: basename(full) };
}

/** Reveal a bot workspace file or generated document in the host OS file manager (B-047). */
export function revealBotFileInExplorer(
  botId: string,
  req: { kind: "workspace" | "document"; path?: string; docId?: string },
): { ok: true; filename: string; fullPath: string } | { ok: false; error: string } {
  const resolved = openBotFileInDefaultApp(botId, { ...req, resolveOnly: true });
  if (!resolved.ok) return resolved;
  if (process.platform === "win32") {
    spawn("explorer.exe", ["/select,", resolved.fullPath], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", ["-R", resolved.fullPath], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [dirname(resolved.fullPath)], { detached: true, stdio: "ignore" }).unref();
  }
  return resolved;
}

/** Watch a bot's workspace directory for live file updates with debounced push callback (B-047). */
export function watchBotWorkspaceFiles(
  botId: string,
  onChange: (files: BotFileEntry[]) => void,
  debounceMs = 250,
): () => void {
  const root = resolve(botFilesDir(botId));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let watcher: ReturnType<typeof watch> | null = null;
  try {
    watcher = watch(
      root,
      { recursive: process.platform === "win32" || process.platform === "darwin" },
      () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          onChange(listBotWorkspaceAndDocs(botId));
        }, debounceMs);
      },
    );
  } catch {
    return () => {};
  }
  return () => {
    if (timer) clearTimeout(timer);
    watcher?.close();
  };
}
