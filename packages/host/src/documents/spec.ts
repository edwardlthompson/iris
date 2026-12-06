import { z } from "zod";
import { blockSchema, cellSchema, chartSchema } from "./spec-blocks.js";

export const DOC_KINDS = ["xlsx", "docx", "pptx", "pdf", "csv", "md", "txt", "html"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

const sheetSchema = z.object({
  name: z.string().min(1).max(31),
  columns: z.array(z.string().max(200)).max(30).optional(),
  rows: z.array(z.array(cellSchema).max(30)).max(500),
  charts: z.array(chartSchema).max(4).optional(),
});

const slideSchema = z.object({
  title: z.string().min(1).max(200),
  blocks: z.array(blockSchema).max(20).optional(),
});

export const documentSchema = z.object({
  kind: z.enum(DOC_KINDS),
  title: z.string().min(1).max(200),
  filename: z.string().max(120).optional(),
  blocks: z.array(blockSchema).max(200).optional(),
  sheets: z.array(sheetSchema).max(12).optional(),
  slides: z.array(slideSchema).max(40).optional(),
});

export type DocumentSpec = z.infer<typeof documentSchema>;
export type SheetSpec = NonNullable<DocumentSpec["sheets"]>[number];
export type SlideSpec = NonNullable<DocumentSpec["slides"]>[number];

export type ParseResult = { ok: true; spec: DocumentSpec } | { ok: false; error: string };

/** Checks a bot's document arguments. The error names the first problems, so the model can fix them and retry. */
export function parseDocumentSpec(input: unknown): ParseResult {
  const parsed = documentSchema.safeParse(input);
  if (parsed.success) return { ok: true, spec: parsed.data };
  const problems = parsed.error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`);
  return { ok: false, error: problems.join("; ") };
}
