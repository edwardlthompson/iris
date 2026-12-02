import { z } from "zod";

/**
 * A GitHub release that finished (every file published, its run passed) or failed. The host sends each release once,
 * to a paired phone. The phone never sees a token or an account.
 */
export const ReleaseEventSchema = z
  .object({
    v: z.literal(1),
    type: z.literal("release"),
    repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "owner/name"),
    tag: z.string().min(1).max(200),
    name: z.string().max(300),
    url: z
      .string()
      .url()
      .refine((u) => u.startsWith("https://github.com/"), "a GitHub https link"),
    outcome: z.enum(["finished", "failed"]),
    at: z.string().datetime(),
  })
  .strict();

export type ReleaseEvent = z.infer<typeof ReleaseEventSchema>;
