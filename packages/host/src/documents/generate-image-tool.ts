import { homedir } from "node:os";
import { join } from "node:path";
import type { BotAttachment } from "../bot-threads.js";
import { createImageService, defaultCloudImageEngines } from "../image-service.js";
import { detectTypographyRoute } from "../image-studio-pro.js";
import { documentFilename, newDocumentId, saveDocumentFile, type ImageKind } from "./store.js";

const IMAGE_MIME: Record<ImageKind, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

function imageKindFromBase64(b64: string): ImageKind {
  if (b64.startsWith("UklGR")) return "webp";
  if (b64.startsWith("/9j/")) return "jpg";
  return "png";
}

export type GenerateImageDeps = {
  generate?: (opts: {
    threadId: string;
    prompt: string;
    width?: number;
    height?: number;
    preferEngine?: string;
  }) => Promise<{ ok: true; base64: string } | { ok: false; reason: string }>;
};

let sharedImageSvc: ReturnType<typeof createImageService> | null = null;

/** Register the host's running singleton image service so bots share its concurrency guard, watchdog, and spend tracker. */
export function setSharedImageService(svc: ReturnType<typeof createImageService> | null): void {
  sharedImageSvc = svc;
}

function getOrCreateImageService(): ReturnType<typeof createImageService> {
  if (sharedImageSvc) return sharedImageSvc;
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "images-host");
  sharedImageSvc = createImageService({
    dir,
    cloudEngines: () => defaultCloudImageEngines(),
  });
  return sharedImageSvc;
}

async function defaultGenerate(opts: {
  threadId: string;
  prompt: string;
  width?: number;
  height?: number;
  preferEngine?: string;
}): Promise<{ ok: true; base64: string } | { ok: false; reason: string }> {
  const svc = getOrCreateImageService();
  const replies: Array<Record<string, unknown>> = [];
  await svc.handle(
    {
      type: "image_generate",
      threadId: opts.threadId,
      prompt: opts.prompt,
      engine: "auto",
      ...(opts.width ? { width: opts.width } : {}),
      ...(opts.height ? { height: opts.height } : {}),
      ...(opts.preferEngine ? { preferEngine: opts.preferEngine } : {}),
    },
    (r) => replies.push(r),
  );
  const err = replies.find((r) => r.type === "image_error");
  if (err) return { ok: false, reason: String(err.reason || "Image generation failed.") };
  const done = replies.find((r) => r.type === "image_done") as
    { receipts?: Array<{ id: string }> } | undefined;
  const id = done?.receipts?.[0]?.id;
  if (!id) return { ok: false, reason: "No image receipt was returned." };
  replies.length = 0;
  await svc.handle({ type: "image_get", id }, (r) => replies.push(r));
  const data = replies.find((r) => r.type === "image_data") as { base64?: string } | undefined;
  if (!data?.base64) return { ok: false, reason: "Could not read generated image bytes." };
  return { ok: true, base64: data.base64 };
}

/** The generate_image bot tool: generates an image and attaches it to the reply for inline display. */
export async function runGenerateImageTool(
  args: Record<string, unknown>,
  ctx: { ownerId: string; documents: BotAttachment[] },
  deps: GenerateImageDeps = {},
): Promise<string> {
  const prompt = String(args.prompt ?? "").trim();
  if (!prompt) return "Provide a visual prompt to generate an image.";
  const width =
    typeof args.width === "number" && Number.isFinite(args.width) && args.width > 0
      ? Math.round(args.width)
      : undefined;
  const height =
    typeof args.height === "number" && Number.isFinite(args.height) && args.height > 0
      ? Math.round(args.height)
      : undefined;
  // A typography picture asks for its text engine (image-studio-pro.ts); the image service uses it when it is set up.
  const preferEngine = detectTypographyRoute(prompt).recommendedModel ?? undefined;
  const gen = await (deps.generate ?? defaultGenerate)({
    threadId: ctx.ownerId,
    prompt,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(preferEngine ? { preferEngine } : {}),
  });
  if (!gen.ok) return `Could not generate image: ${gen.reason}`;
  const kind = imageKindFromBase64(gen.base64);
  const bytes = Buffer.from(gen.base64, "base64");
  const id = newDocumentId();
  const requestedName = typeof args.filename === "string" ? args.filename.trim() : undefined;
  const filename = documentFilename(prompt, kind, requestedName);
  saveDocumentFile(ctx.ownerId, id, kind, bytes);
  const attachment: BotAttachment = {
    id,
    filename,
    mime: IMAGE_MIME[kind],
    bytes: bytes.length,
  };
  ctx.documents.push(attachment);
  const kb = Math.max(1, Math.round(bytes.length / 1024));
  return `Generated image ${filename} (${kb} KB). It is attached and displayed inline for the user.`;
}
