/** One file the phone attached to a prompt: raw base64 data, a file name and a MIME type. */
export type AcpMedia = { name: string; mimeType: string; dataBase64: string };

/** One ACP content block of a prompt, other than the text block. */
export type PromptBlock = Record<string, unknown>;

/** What the agent's initialize reply says it accepts in a prompt (promptCapabilities). */
export type PromptCapabilities = {
  audio?: boolean;
  embeddedContext?: boolean;
  [key: string]: unknown;
};

/**
 * Largest file sent inline. Antigravity 1.5.29 and newer refuse larger files in remote-agent conversations, so
 * Iris refuses them before the prompt is sent rather than letting the agent reject the whole turn.
 */
export const ACP_MEDIA_MAX_BYTES = 8 * 1024 * 1024;

/** The number of bytes a base64 string decodes to. */
export function decodedBytes(dataBase64: string): number {
  const clean = dataBase64.replace(/\s+/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

/**
 * Turns attached media into prompt blocks. Audio goes as an inline audio block. Video and PDF go as embedded
 * resources. Nothing is sent unless the agent advertised it: audio needs promptCapabilities.audio, and the
 * embedded kinds need promptCapabilities.embeddedContext or the audio flag. Anything else is listed in `skipped`
 * so the caller can keep the text the phone already sent.
 */
export function mediaPromptBlocks(
  media: AcpMedia[],
  caps: PromptCapabilities | null,
): { blocks: PromptBlock[]; skipped: string[] } {
  const blocks: PromptBlock[] = [];
  const skipped: string[] = [];
  for (const item of media) {
    const mime = item.mimeType.toLowerCase();
    if (mime.startsWith("audio/") && caps?.audio === true) {
      blocks.push({ type: "audio", data: item.dataBase64, mimeType: mime });
      continue;
    }
    const embeddable = mime.startsWith("video/") || mime === "application/pdf";
    if (embeddable && (caps?.embeddedContext === true || caps?.audio === true)) {
      blocks.push({
        type: "resource",
        resource: {
          uri: `iris-attachment:///${encodeURIComponent(item.name)}`,
          mimeType: mime,
          blob: item.dataBase64,
        },
      });
      continue;
    }
    skipped.push(item.name);
  }
  return { blocks, skipped };
}
