import { z } from "zod";

/** Safe is the default everywhere. Unrestricted is opt-in per host (decision IMG-6). */
export const ImageContentModeSchema = z.enum(["safe", "unrestricted"]);
export type ImageContentMode = z.infer<typeof ImageContentModeSchema>;

export const ImageOpSchema = z.enum(["generate", "img2img", "inpaint", "upscale", "style"]);
export type ImageOp = z.infer<typeof ImageOpSchema>;

/** How an engine wants its prompt written (see the dialect translator). */
export const ImageDialectSchema = z.enum(["tags", "sentence"]);
export type ImageDialect = z.infer<typeof ImageDialectSchema>;

export const ImageSizeSchema = z.object({
  width: z.number().int().min(64).max(8192),
  height: z.number().int().min(64).max(8192),
});
export type ImageSize = z.infer<typeof ImageSizeSchema>;

export const EngineInfoSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["local", "cloud"]),
  models: z.array(z.string()).default([]),
  ops: z.array(ImageOpSchema).min(1),
  /** Every engine supports Safe. Unrestricted is listed only when the engine's own terms allow it. */
  contentModes: z
    .array(ImageContentModeSchema)
    .refine((m) => m.includes("safe"), { message: "every engine must support safe mode" }),
  dialect: ImageDialectSchema,
  /** Sizes the model handles well. The translator snaps a request to the closest one. */
  sizes: z.array(ImageSizeSchema).min(1),
  /** Price per image in USD. Zero for a local engine. Null when unknown. */
  pricePerImageUsd: z.number().min(0).nullable().default(null),
  /** Cloud only: the user marked this engine's terms as allowing Unrestricted content. */
  userMarkedUnrestricted: z.boolean().default(false),
});
export type EngineInfo = z.infer<typeof EngineInfoSchema>;

/** The render quality a picture can be made at. Only an engine that takes one (GPT Image 2 on Venice) uses it. */
export const IMAGE_QUALITIES = ["low", "medium", "high"] as const;
export const ImageQualitySchema = z.enum(IMAGE_QUALITIES);
export type ImageQuality = z.infer<typeof ImageQualitySchema>;

export const ImageJobSchema = z
  .object({
    prompt: z.string().trim().min(1).max(4000),
    negativePrompt: z.string().max(2000).optional(),
    width: z.number().int().min(64).max(8192),
    height: z.number().int().min(64).max(8192),
    steps: z.number().int().min(1).max(150).optional(),
    seed: z.number().int().min(0).optional(),
    /** Render quality for an engine that takes one (GPT Image 2 on Venice). Absent means the engine's own default. */
    quality: ImageQualitySchema.optional(),
    /** A checkpoint file name, for an engine that holds several. Absent means the engine's own default. */
    model: z
      .string()
      .trim()
      .min(1)
      .max(260)
      .refine((m) => !m.includes("..") && !m.includes("\\"), {
        message: "a model is named by its file name, with no folders above it",
      })
      .optional(),
    count: z.number().int().min(1).max(8).default(1),
    op: ImageOpSchema.default("generate"),
    contentMode: ImageContentModeSchema.default("safe"),
    /** Id of an image already stored on the host. Required for img2img, style, inpaint and upscale. */
    inputImageId: z.string().min(1).optional(),
    /** img2img: how far the picture may change, from 0 (keep the input) to 1 (replace it). The adapter defaults to 0.6. */
    strength: z.number().min(0).max(1).optional(),
    /** upscale: the factor. The adapter defaults to 2. */
    scale: z.union([z.literal(2), z.literal(4)]).optional(),
    /** Studio sampler controls forwarded to ComfyUI / A1111 / hosted engines (E-007). */
    cfg: z.number().min(0).max(30).optional(),
    sampler: z.string().min(1).max(60).optional(),
    scheduler: z.string().min(1).max(60).optional(),
    seamlessTile: z.boolean().optional(),
    transparentBg: z.boolean().optional(),
    styleStrength: z.number().min(0).max(2).optional(),
    loras: z
      .array(z.object({ name: z.string().min(1).max(200), weight: z.number().min(-2).max(2) }))
      .max(8)
      .optional(),
    controlNet: z
      .enum(["none", "canny", "depth", "pose", "scribble", "lineart", "tile", "softedge", "mlsd"])
      .optional(),
    adetailer: z.boolean().optional(),
    extraReferenceIds: z.array(z.string().min(1)).max(4).optional(),
    outpaint: z
      .object({
        top: z.number().int().min(0).max(1024).optional(),
        bottom: z.number().int().min(0).max(1024).optional(),
        left: z.number().int().min(0).max(1024).optional(),
        right: z.number().int().min(0).max(1024).optional(),
      })
      .optional(),
  })
  .refine((j) => j.op === "generate" || Boolean(j.inputImageId), {
    message: "this op needs an input image",
    path: ["inputImageId"],
  });
export type ImageJob = z.infer<typeof ImageJobSchema>;

export type ImageProgress = { step: number; of: number };

/** The picture bytes an op works on. The host reads them from its store and never sends them over the wire. */
export type ImageRunInput = { image?: Uint8Array; mask?: Uint8Array };

export type ImageResult = {
  engineId: string;
  model: string | null;
  seed: number | null;
  width: number;
  height: number;
  steps: number | null;
  seconds: number;
  costUsd: number;
  /** The text actually sent to the engine, shown as "Sent as". */
  sentPrompt: string;
  images: Array<{ id: string; bytes: Uint8Array }>;
};

export type EngineHealth = "healthy" | "degraded" | "down";

/** The one shape the router, the pool and the phone see for every image backend. */
export type ImageEngine = {
  id: string;
  kind: "local" | "cloud";
  describe(): Promise<EngineInfo>;
  health(): Promise<EngineHealth>;
  run(
    job: ImageJob,
    onProgress: (p: ImageProgress) => void,
    signal: AbortSignal,
    input?: ImageRunInput,
  ): Promise<ImageResult>;
};
