import { readBotThread } from "../bot-threads.js";
import { kindFromFilename, readDocumentFile } from "./store.js";

export type ServedDocument =
  { ok: true; filename: string; mime: string; bytes: Buffer } | { ok: false; error: string };

/** A document a bot made, read back for the phone to save. Only a file listed in that bot's own thread is served. */
export function readBotDocument(botId: string, docId: string): ServedDocument {
  const att = readBotThread(botId, 100_000)
    .flatMap((entry) => entry.attachments ?? [])
    .find((a) => a.id === docId);
  if (!att) return { ok: false, error: "That document is not in this bot's thread." };
  const kind = kindFromFilename(att.filename);
  const bytes = kind ? readDocumentFile(botId, docId, kind) : null;
  if (!kind || !bytes) return { ok: false, error: "That document is no longer on this host." };
  return { ok: true, filename: att.filename, mime: att.mime, bytes };
}
