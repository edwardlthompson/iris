import { z } from "zod";

export const ProofRequirementSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  status: z.enum(["pending", "met", "unmet", "deferred"]),
  filesChanged: z.array(z.string()).optional(),
  verificationCmd: z.string().optional(),
  note: z.string().optional(),
});

export const ProofDecisionSchema = z.object({
  id: z.string().min(1),
  question: z.string(),
  choices: z.array(z.string()),
  chosen: z.string(),
  confidence: z.number().min(0).max(1),
  model: z.string(),
});

export const ProofAdversaryStampSchema = z.object({
  approved: z.boolean(),
  reviewerModel: z.string(),
  reviewerKind: z.enum(["jev", "pool", "ollama", "skipped"]),
  latencyMs: z.number().nonnegative(),
  costUsd: z.number().nonnegative(),
  round: z.number().int().nonnegative(),
  jevTokensRemaining: z.number().nullable().optional(),
  objections: z
    .array(
      z.object({
        reqId: z.string(),
        reason: z.string(),
        citedPath: z.string().optional(),
      }),
    )
    .default([]),
});

export const ProofReceiptSchema = z.object({
  turnId: z.string().nullable().optional(),
  checklist: z.array(ProofRequirementSchema).default([]),
  adversary: ProofAdversaryStampSchema.nullable().optional(),
  decisions: z.array(ProofDecisionSchema).default([]),
});

export type ProofRequirement = z.infer<typeof ProofRequirementSchema>;
export type ProofDecision = z.infer<typeof ProofDecisionSchema>;
export type ProofAdversaryStamp = z.infer<typeof ProofAdversaryStampSchema>;
export type ProofReceipt = z.infer<typeof ProofReceiptSchema>;
