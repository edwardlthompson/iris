import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** An image the phone attached to a chat message: base64 data, a file name, and a MIME type. */
export type ChatImage = { data: string; name?: string; type?: string };

/** The most images one message keeps. Matches the pool leg's limit. */
export const CHAT_IMAGE_LIMIT = 4;
/** Longest base64 string kept for one image. Larger images are skipped, not truncated. */
export const CHAT_IMAGE_BASE64_LIMIT = 1_500_000;

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** The folder the attached images are written to, under the image folder. */
export function chatAttachmentDir(imagesHostDir: string): string {
  return join(imagesHostDir, "chat-attachments");
}

/** What happened to the images on one message: the paths written, and how many were not kept. */
export type SavedChatImages = { paths: string[]; skipped: number };

/**
 * Writes each attached image to `dir` so the Claude CLI can open it with its Read tool.
 * Skips anything that is not a supported image, is too large, or is past the per-message limit,
 * and counts the skipped ones so the caller can tell the user.
 */
export function saveChatImages(images: ChatImage[] | undefined, dir: string): SavedChatImages {
  const list = images || [];
  const paths: string[] = [];
  let skipped = Math.max(0, list.length - CHAT_IMAGE_LIMIT);
  for (const img of list.slice(0, CHAT_IMAGE_LIMIT)) {
    const ext = EXTENSIONS[String(img.type || "").toLowerCase()];
    if (
      !ext ||
      typeof img.data !== "string" ||
      !img.data ||
      img.data.length > CHAT_IMAGE_BASE64_LIMIT
    ) {
      skipped += 1;
      continue;
    }
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${randomUUID()}.${ext}`);
    writeFileSync(path, Buffer.from(img.data, "base64"));
    paths.push(path);
  }
  return { paths, skipped };
}

/** The note added to the prompt so Claude knows which image files are attached. Empty when there are none. */
export function attachedImagesNote(paths: string[]): string {
  if (!paths.length) return "";
  const lines = paths.map((p) => `- ${p}`).join("\n");
  return `\n\n[The user attached ${paths.length === 1 ? "an image" : `${paths.length} images`}. Open ${paths.length === 1 ? "it" : "each"} with the Read tool to see ${paths.length === 1 ? "it" : "them"}:\n${lines}]`;
}

/** The user's text with a line saying how many images were attached, so the chat log shows them. */
export function withImageTag(text: string, count: number): string {
  if (count <= 0) return text;
  return `${text}\n[${count} image${count === 1 ? "" : "s"} attached]`;
}

/** The note for images that were attached but not kept. Empty when every image was kept. */
export function skippedImagesNote(skipped: number): string {
  if (skipped <= 0) return "";
  const noun = skipped === 1 ? "image was" : "images were";
  return `\n\n[${skipped} attached ${noun} not kept (too large, not a PNG, JPEG, WebP or GIF, or over the ${CHAT_IMAGE_LIMIT}-image limit). Tell the user it was not seen.]`;
}
