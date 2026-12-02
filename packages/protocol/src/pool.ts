import { z } from "zod";
import { CapabilitiesSchema } from "./capabilities.js";

export const TopologySchema = z.enum(["direct", "pool"]);
export type Topology = z.infer<typeof TopologySchema>;

export const PoolAuthSchema = z
  .object({
    mode: z.enum(["pool", "byok"]),
    keyRef: z.string().min(1),
  })
  .strict();

export const PoolLimitsSchema = z
  .object({
    rpm: z.number().positive().optional(),
    monthlyCapUsd: z.number().nonnegative().optional(),
  })
  .strict();

/** Static Pool config shape (methods are runtime). */
/** Provider data handling for a pool. Absent means the OpenRouter default (deny + ZDR). */
export const PoolPrivacySchema = z
  .object({
    dataCollection: z.enum(["allow", "deny"]),
    zdr: z.boolean(),
  })
  .strict();

export type PoolPrivacy = z.infer<typeof PoolPrivacySchema>;

/** The OpenRouter setting when a pool has none: providers must not retain prompts, and only ZDR endpoints serve. */
export const DEFAULT_OPENROUTER_PRIVACY: PoolPrivacy = { dataCollection: "deny", zdr: true };

/** Picker label for a pool's retention setting. Empty for pools with no provider-retention setting. */
export function poolPrivacyLabel(pool: { id: string; privacy?: PoolPrivacy | undefined }): string {
  if (pool.id !== "openrouter") return "";
  const p = pool.privacy ?? DEFAULT_OPENROUTER_PRIVACY;
  if (p.dataCollection === "deny" && p.zdr) return "ZDR · providers may not retain";
  return "May retain prompts (ZDR off)";
}

export const PoolSchema = z
  .object({
    id: z.string().min(1),
    baseUrl: z.string().url(),
    auth: PoolAuthSchema,
    limits: PoolLimitsSchema.default({}),
    privacy: PoolPrivacySchema.optional(),
  })
  .strict();

export type Pool = z.infer<typeof PoolSchema>;

export const ModelCardSchema = z
  .object({
    canonicalId: z.string().min(1),
    poolId: z.string().min(1),
    nativeId: z.string().min(1),
    ctx: z.number().int().positive(),
    priceIn: z.number().nonnegative(),
    priceOut: z.number().nonnegative(),
    capabilities: CapabilitiesSchema,
  })
  .strict();

export type ModelCard = z.infer<typeof ModelCardSchema>;
