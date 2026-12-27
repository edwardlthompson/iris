import { z } from "zod";

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, "sha256 must be 64 lowercase hex chars");

export const PinnedGgufSourceSchema = z.object({
  repo: z.string().min(3),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  file: z.string().endsWith(".gguf"),
  sizeBytes: z.number().int().positive(),
  sha256: Sha256Schema,
});

export const LlamacppCatalogEntrySchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  licence: z.string().min(1),
  params: z.string().min(1),
  quant: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  source: PinnedGgufSourceSchema,
  fallback: PinnedGgufSourceSchema.optional(),
  minFreeVramGb: z.number().positive(),
});

export type PinnedGgufSource = z.infer<typeof PinnedGgufSourceSchema>;
export type LlamacppCatalogEntry = z.infer<typeof LlamacppCatalogEntrySchema>;

/** Builds a commit-pinned Hugging Face resolve URL for a GGUF file. */
export function pinnedGgufUrl(source: PinnedGgufSource): string {
  return `https://huggingface.co/${source.repo}/resolve/${source.commit}/${encodeURIComponent(source.file)}`;
}

/** Validates a catalog entry, refusing missing or invalid sha256 checksums (S92-05 / brief S91-05). */
export function validateLlamacppEntry(raw: unknown): LlamacppCatalogEntry {
  return LlamacppCatalogEntrySchema.parse(raw);
}

/**
 * Single pinned llama.cpp catalog entry: Muse Glimmer 1.5 30B (Q4_K_M, Apache 2.0).
 * Resolved from Hugging Face API with LFS sha256 on 2026-12-27 (see docs/DECISIONS.md LL-1).
 */
export const MUSE_GLIMMER_1_5_30B: LlamacppCatalogEntry = validateLlamacppEntry({
  id: "muse-glimmer-1.5-30b",
  label: "Muse Glimmer 1.5 30B",
  licence: "Apache 2.0",
  params: "30B",
  quant: "Q4_K_M",
  sizeBytes: 17_306_348_160,
  source: {
    repo: "bartowski/Muse-Glimmer-1.5-30B-GGUF",
    commit: "3c3ccdaf7ac7a143554f67852ad2979e7ceb3733",
    file: "Muse-Glimmer-1.5-30B-Q4_K_M.gguf",
    sizeBytes: 17_306_348_160,
    sha256: "70c3bdbb72b581b457ec7b53199b9a6411f857f9212faa4c6ae908d302cf3b32",
  },
  fallback: {
    repo: "AtomicChat/Muse-Glimmer-1.5-30B-GGUF",
    commit: "be525b363f07782fd30093f0cae6fe6dae9cee9d",
    file: "Muse-Glimmer-1.5-30B-Q4_K_M.gguf",
    sizeBytes: 16_935_315_776,
    sha256: "0e9c64737b4d660a0e7399714792e7a2f55d75fef205e7354e6deec5136feb5e",
  },
  minFreeVramGb: 20,
});

export const LLAMACPP_CATALOG: readonly LlamacppCatalogEntry[] = Object.freeze([
  MUSE_GLIMMER_1_5_30B,
]);

export function findLlamacppCatalogEntry(id: string): LlamacppCatalogEntry | undefined {
  return LLAMACPP_CATALOG.find((e) => e.id === id);
}
