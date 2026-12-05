import { z } from "zod";
import { PresetIdSchema } from "./ledger.js";

export const ImageCategorySchema = z.enum([
  "photo",
  "illustration",
  "text-in-image",
  "logo-vector",
  "product-architecture",
  "concept-art",
  "other",
]);
export type ImageCategory = z.infer<typeof ImageCategorySchema>;

/** One finished image: what it cost, how long it took, and what the user thought of it. */
export const ImageBenchRowSchema = z.object({
  at: z.number().int().nonnegative(),
  engineId: z.string().min(1),
  model: z.string().nullable(),
  category: ImageCategorySchema,
  seconds: z.number().min(0),
  costUsd: z.number().min(0),
  /** 1 = kept or picked in a blind A/B, 0 = discarded or lost an A/B, null = no opinion yet. */
  quality: z.number().min(0).max(1).nullable(),
  /** "benchmark" rows come from Measure my engines; "use" rows from normal use. */
  source: z.enum(["benchmark", "use"]),
  preset: PresetIdSchema.optional(),
});
export type ImageBenchRow = z.infer<typeof ImageBenchRowSchema>;
