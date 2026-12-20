import { ACP_MEDIA_MAX_BYTES, decodedBytes, type AcpMedia } from "@iris/adapter-acp";

/** A file the phone attached to a prompt: base64 data, a file name and a MIME type. */
export type PromptMedia = { data: string; name?: string; type?: string };

/** The files one prompt sends to a command-line leg, or the reason the prompt was refused before any was sent. */
export type CliMedia = { media: AcpMedia[]; tooLarge: string | null };

/** Audio, video and PDF only. Images keep their own path (saved to disk and named in the prompt text). */
const SENDABLE = /^(audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|application\/pdf)$/i;

/** The MiB figure the over-size message quotes, from the same limit the adapter enforces. */
const LIMIT_MIB = ACP_MEDIA_MAX_BYTES / (1024 * 1024);

/**
 * The audio, video and PDF files a prompt carries for the Antigravity leg. Other legs and other kinds of file get
 * none here. A file over the Antigravity limit refuses the whole prompt before anything is sent, so the other
 * legs never run it without the file.
 */
export function cliMediaFromPrompt(leg: string, items: PromptMedia[] | undefined): CliMedia {
  if (leg !== "antigravity" || !items?.length) return { media: [], tooLarge: null };
  const media: AcpMedia[] = [];
  for (const item of items) {
    const mime = String(item.type || "").toLowerCase();
    if (!SENDABLE.test(mime) || typeof item.data !== "string" || !item.data) continue;
    const name =
      (item.name || "attachment").replace(/[^\w.-]+/g, "_").slice(0, 120) || "attachment";
    if (decodedBytes(item.data) > ACP_MEDIA_MAX_BYTES) {
      return {
        media: [],
        tooLarge: `${name} is over ${LIMIT_MIB} MiB. Antigravity takes files up to ${LIMIT_MIB} MiB, so this prompt was not sent.`,
      };
    }
    media.push({ name, mimeType: mime, dataBase64: item.data });
  }
  return { media, tooLarge: null };
}
