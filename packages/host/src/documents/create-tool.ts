import type { BotAttachment } from "../bot-threads.js";
import { createDocument } from "./create.js";

/** The create_document tool: makes the file and returns the words the model reads back. */
export async function runCreateDocument(
  args: Record<string, unknown>,
  ctx: { ownerId: string; documents: BotAttachment[] },
): Promise<string> {
  const made = await createDocument(ctx.ownerId, args);
  if (!made.ok) return `Could not make the document: ${made.error}`;
  ctx.documents.push(made.attachment);
  const kb = Math.max(1, Math.round(made.attachment.bytes / 1024));
  return `Made ${made.attachment.filename} (${kb} KB). It is attached to this answer, and the user can save it.`;
}
