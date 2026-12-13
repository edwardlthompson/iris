import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { inspectDocumentTool } from "./pool-doc-inspect.js";

/** Save and parse arbitrary chat/bot file attachments (`.pdf`, `.csv`, `.xlsx`, `.docx`, audio/video). */
export async function parseAttachmentPayload(opts: {
  fileName: string;
  dataBase64: string;
  mime?: string | undefined;
}): Promise<{ ok: boolean; savedPath: string; extractedText: string }> {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "attachments");
  mkdirSync(dir, { recursive: true });
  const safeName = opts.fileName.replace(/[^a-z0-9._-]+/gi, "_") || "attachment.bin";
  const savedPath = join(dir, `${Date.now()}-${safeName}`);
  const buf = Buffer.from(String(opts.dataBase64 || ""), "base64");
  writeFileSync(savedPath, buf);
  const ext = extname(safeName).toLowerCase();
  if ([".txt", ".md", ".csv", ".json", ".ts", ".js", ".py", ".log"].includes(ext)) {
    return { ok: true, savedPath, extractedText: buf.toString("utf8").slice(0, 12_000) };
  }
  if ([".pdf", ".docx", ".xlsx"].includes(ext)) {
    const text = await inspectDocumentTool(savedPath, undefined, dir).catch(() => "");
    return {
      ok: true,
      savedPath,
      extractedText: text || `Saved ${safeName} (${buf.length} bytes).`,
    };
  }
  return {
    ok: true,
    savedPath,
    extractedText: `Attached media ${safeName} (${opts.mime || ext || "binary"}, ${buf.length} bytes) at ${savedPath}.`,
  };
}
