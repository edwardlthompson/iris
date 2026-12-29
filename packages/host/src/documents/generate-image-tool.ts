import { homedir } from "node:os";
import { join } from "node:path";
import { createImageService, defaultCloudImageEngines } from "../image-service.js";
import { detectTypographyRoute } from "../image-studio-pro.js";

export type GenerateImageDeps = {
  /** Makes one picture and keeps it sealed. Resolves to its id, never to its bytes. */
  generate?: (opts: {
    threadId: string;
    prompt: string;
    width?: number;
    height?: number;
    preferEngine?: string;
  }) => Promise<{ ok: true; id: string } | { ok: false; reason: string }>;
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
}): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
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
  return { ok: true, id };
}

/**
 * The generate_image bot tool. It makes a picture and keeps it sealed to the user's paired devices. The agent is told
 * the picture's id and nothing else: its bytes are never returned, never attached to the reply, and never saved as a
 * document. Only the user opens it, on their own phone.
 */
export async function runGenerateImageTool(
  args: Record<string, unknown>,
  ctx: { ownerId: string },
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
  return (
    `Made a picture (${gen.id}). It is kept sealed to the user's paired devices: it is not attached to this reply, ` +
    "not shown to you, and not saved to any gallery. The user opens it on their own phone."
  );
}
