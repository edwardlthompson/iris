import type { BotAttachment } from "../bot-threads.js";
import type { DocKind } from "./spec.js";
import { parseDocumentSpec } from "./spec.js";
import { renderDocument } from "./render.js";
import { documentFilename, MAX_DOC_BYTES, newDocumentId, saveDocumentFile } from "./store.js";

export const DOC_MIME: Record<DocKind, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  pdf: "application/pdf",
  csv: "text/csv",
  md: "text/markdown",
  txt: "text/plain",
  html: "text/html",
};

export type CreateResult = { ok: true; attachment: BotAttachment } | { ok: false; error: string };

/** Checks a bot's arguments, renders the file, and stores it under the bot that made it. */
export async function createDocument(
  ownerId: string,
  args: Record<string, unknown>,
): Promise<CreateResult> {
  const parsed = parseDocumentSpec(args);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const { spec } = parsed;
  let bytes: Buffer;
  try {
    bytes = await renderDocument(spec);
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `rendering failed (${why.slice(0, 200)})` };
  }
  if (bytes.length > MAX_DOC_BYTES) {
    return { ok: false, error: "the file is too large; use fewer rows or blocks" };
  }
  const id = newDocumentId();
  const filename = documentFilename(spec.title, spec.kind, spec.filename);
  saveDocumentFile(ownerId, id, spec.kind, bytes);
  return {
    ok: true,
    attachment: { id, filename, mime: DOC_MIME[spec.kind], bytes: bytes.length },
  };
}
