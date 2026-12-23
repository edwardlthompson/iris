import type { ImageQuality } from "@iris/protocol";

export type ImageLadderTier = "unrestricted" | "restricted" | "local";

export type ImageLadderEntry = {
  id: string;
  model: string;
  label: string;
  vendor: string;
  tier: ImageLadderTier;
  score: number;
  priceUsd: number;
  /** Venice's price per image at each quality, for a model that takes a quality setting. Absent: the model takes none. */
  qualityPricesUsd?: Record<ImageQuality, number>;
  band: "Expensive" | "Balanced" | "Savings";
  notes: string;
};

/**
 * Local ComfyUI checkpoint benchmark ladder (GenEval / HPSv2 quality ranking, highest first).
 * Native size is 512x512 for all three bundled checkpoints; running them at 1024x1024 causes artifacts.
 */
export const LOCAL_IMAGE_LADDER: readonly ImageLadderEntry[] = [
  {
    id: "flux2-dev-fp8",
    model: "flux2_dev_fp8mixed.safetensors",
    label: "FLUX.2-dev (fp8)",
    vendor: "Local · Black Forest Labs",
    tier: "local",
    score: 94,
    priceUsd: 0,
    band: "Expensive",
    notes: "1024px · ~48 GB+ VRAM (35.5 GB fp8 + Mistral-3 text encoder)",
  },
  {
    id: "flux1-krea-dev-fp8",
    model: "flux1-krea-dev_fp8_scaled.safetensors",
    label: "FLUX.1 Krea-dev (fp8)",
    vendor: "Local · Black Forest Labs",
    tier: "local",
    score: 91,
    priceUsd: 0,
    band: "Expensive",
    notes: "1024px · Krea aesthetic Flux UNet (16-24 GB VRAM)",
  },
  {
    id: "cyberrealistic-flux-v21",
    model: "CyberRealistic_Flux_V2.1_AIO.safetensors",
    label: "CyberRealistic Flux v2.1 AIO",
    vendor: "Local · Cyberdelia",
    tier: "local",
    score: 90,
    priceUsd: 0,
    band: "Expensive",
    notes: "1024px · all-in-one photorealistic Flux (16-24 GB VRAM)",
  },
  {
    id: "flux1-dev-fp8",
    model: "flux1-dev-fp8.safetensors",
    label: "FLUX.1-dev (fp8)",
    vendor: "Local · Black Forest Labs",
    tier: "local",
    score: 89,
    priceUsd: 0,
    band: "Expensive",
    notes: "1024px · 20 steps CFG 1 · best local quality for 16-24GB GPUs",
  },
  {
    id: "flux1-schnell-fp8",
    model: "flux1-schnell-fp8.safetensors",
    label: "FLUX.1-schnell (fp8)",
    vendor: "Local · Black Forest Labs",
    tier: "local",
    score: 85,
    priceUsd: 0,
    band: "Balanced",
    notes: "1024px · 4 steps CFG 1 · fast Apache-2.0 Flux",
  },
  {
    id: "sd35-large-fp8",
    model: "sd3.5_large_fp8_scaled.safetensors",
    label: "Stable Diffusion 3.5 Large (fp8)",
    vendor: "Local · Stability AI",
    tier: "local",
    score: 82,
    priceUsd: 0,
    band: "Balanced",
    notes: "1024px · 28 steps CFG 4.5 · prompt adherence & typography",
  },
  {
    id: "realvisxl-v5",
    model: "RealVisXL_V5.0_fp16.safetensors",
    label: "RealVisXL V5.0 (fp16)",
    vendor: "Local · SG161222",
    tier: "local",
    score: 80,
    priceUsd: 0,
    band: "Balanced",
    notes: "1024px · 20 steps CFG 7 · photorealistic SDXL fine-tune",
  },
  {
    id: "juggernaut-xl-v9",
    model: "Juggernaut-XL_v9_RunDiffusionPhoto_v2.safetensors",
    label: "Juggernaut XL v9",
    vendor: "Local · RunDiffusion",
    tier: "local",
    score: 79,
    priceUsd: 0,
    band: "Balanced",
    notes: "1024px · 20 steps CFG 7 · versatile realism & illustration",
  },
  {
    id: "dreamshaper-xl-turbo",
    model: "DreamShaperXL_Turbo_v2_1.safetensors",
    label: "DreamShaper XL v2 Turbo",
    vendor: "Local · Lykon",
    tier: "local",
    score: 77,
    priceUsd: 0,
    band: "Balanced",
    notes: "1024px · 4-6 steps CFG 1.5 · fast artistic SDXL",
  },
  {
    id: "sdxl-base",
    model: "sd_xl_base_1.0.safetensors",
    label: "SDXL 1.0 Base",
    vendor: "Local · Stability AI",
    tier: "local",
    score: 75,
    priceUsd: 0,
    band: "Savings",
    notes: "1024px · 20 steps CFG 7 · official SDXL 1.0 baseline",
  },
  {
    id: "sdxl-turbo",
    model: "sd_xl_turbo_1.0_fp16.safetensors",
    label: "SDXL-Turbo (fp16)",
    vendor: "Local · Stability AI",
    tier: "local",
    score: 74,
    priceUsd: 0,
    band: "Savings",
    notes: "512px native · 4 steps CFG 1 · fast SDXL draft",
  },
  {
    id: "sd15",
    model: "v1-5-pruned-emaonly.safetensors",
    label: "Stable Diffusion 1.5",
    vendor: "Local · RunwayML",
    tier: "local",
    score: 62,
    priceUsd: 0,
    band: "Savings",
    notes: "512px native · 20 steps CFG 7 · classic 4GB+ baseline",
  },
  {
    id: "sd-turbo",
    model: "sd_turbo.safetensors",
    label: "SD-Turbo",
    vendor: "Local · Stability AI",
    tier: "local",
    score: 58,
    priceUsd: 0,
    band: "Savings",
    notes: "512px native · 4 steps CFG 1 · fast 4GB+ draft",
  },
];

const LOCAL_SCORE_BY_FILE = new Map(LOCAL_IMAGE_LADDER.map((m) => [m.model, m.score]));
const LOCAL_RANK_BY_FILE = new Map(LOCAL_IMAGE_LADDER.map((m, i) => [m.model, i + 1]));

/** Benchmark score for a local ComfyUI checkpoint filename (0 when unknown). */
export function localCheckpointScore(fileName: string): number {
  return LOCAL_SCORE_BY_FILE.get(fileName) ?? 0;
}

/** 1-based ladder rank for a local checkpoint filename (null when unranked). */
export function localCheckpointRank(fileName: string): number | null {
  return LOCAL_RANK_BY_FILE.get(fileName) ?? null;
}

/** Picks the highest-ranked installed local checkpoint that is not disabled by the user. */
export function pickBestLocalCheckpoint(
  available: readonly string[],
  disabled: readonly string[] = [],
): string | undefined {
  const blocked = new Set(disabled);
  const active = available.filter((m) => !blocked.has(m));
  if (active.length === 0) return undefined;
  return [...active].sort((a, b) => localCheckpointScore(b) - localCheckpointScore(a))[0];
}

/**
 * Restricted and unrestricted image generator benchmark ladder (scores 0-100, Venice live 1K pricing).
 * Unrestricted models run through Venice native /image/generate with safe_mode: false.
 */
export const IMAGE_LADDER_MODELS: readonly ImageLadderEntry[] = [
  {
    id: "venice-lustify-v8",
    model: "lustify-v8",
    label: "Lustify v8 (Uncensored)",
    vendor: "Venice",
    tier: "unrestricted",
    score: 88,
    priceUsd: 0.01,
    band: "Savings",
    notes: "most_uncensored · photorealism leader",
  },
  {
    id: "venice-lustify-v7",
    model: "lustify-v7",
    label: "Lustify v7 (Uncensored)",
    vendor: "Venice",
    tier: "unrestricted",
    score: 84,
    priceUsd: 0.01,
    band: "Savings",
    notes: "most_uncensored · fallback",
  },
  {
    id: "venice-chroma",
    model: "chroma",
    label: "Chroma (Uncensored)",
    vendor: "Venice",
    tier: "unrestricted",
    score: 81,
    priceUsd: 0.01,
    band: "Savings",
    notes: "uncensored · general & artistic",
  },
  {
    id: "venice-wai",
    model: "wai-Illustrious",
    label: "Anime WAI (Uncensored)",
    vendor: "Venice",
    tier: "unrestricted",
    score: 79,
    priceUsd: 0.01,
    band: "Savings",
    notes: "uncensored · anime & illustration",
  },
  {
    id: "venice-gpt-image-2",
    model: "gpt-image-2",
    label: "GPT Image 2",
    vendor: "OpenAI",
    tier: "restricted",
    score: 96,
    priceUsd: 0.27,
    // Venice's 1K prices per quality. High is the list price above: its docs say $0.26, its model page $0.27.
    qualityPricesUsd: { low: 0.02, medium: 0.07, high: 0.27 },
    band: "Expensive",
    notes: "frontier prompt adherence & text",
  },
  {
    id: "venice-nano-banana-pro",
    model: "nano-banana-pro",
    label: "Nano Banana Pro",
    vendor: "Google",
    tier: "restricted",
    score: 93,
    priceUsd: 0.18,
    band: "Expensive",
    notes: "high-detail composition & realism",
  },
  {
    id: "venice-flux-2-max",
    model: "flux-2-max",
    label: "Flux 2 Max",
    vendor: "Black Forest Labs",
    tier: "restricted",
    score: 91,
    priceUsd: 0.09,
    band: "Balanced",
    notes: "studio photorealism",
  },
  {
    id: "venice-qwen-image-3-pro",
    model: "qwen-image-3-pro",
    label: "Qwen Image 3 Pro",
    vendor: "Qwen",
    tier: "restricted",
    score: 88,
    priceUsd: 0.05,
    band: "Balanced",
    notes: "strong typography & detail",
  },
  {
    id: "venice-flux-2-pro",
    model: "flux-2-pro",
    label: "Flux 2 Pro",
    vendor: "Black Forest Labs",
    tier: "restricted",
    score: 86,
    priceUsd: 0.03,
    band: "Balanced",
    notes: "fast balanced photorealism",
  },
  {
    id: "venice-qwen-image",
    model: "qwen-image",
    label: "Qwen Image",
    vendor: "Qwen",
    tier: "restricted",
    score: 83,
    priceUsd: 0.03,
    band: "Balanced",
    notes: "highest_quality Venice open tier",
  },
  {
    id: "venice-z-image-turbo",
    model: "z-image-turbo",
    label: "Z-Image Turbo",
    vendor: "Venice",
    tier: "restricted",
    score: 78,
    priceUsd: 0.01,
    band: "Savings",
    notes: "default fastest · low cost",
  },
];

export function imageLadderByTier(tier: ImageLadderTier): ImageLadderEntry[] {
  return IMAGE_LADDER_MODELS.filter((m) => m.tier === tier).sort((a, b) => b.score - a.score);
}

const SCORE_BY_ID = new Map(IMAGE_LADDER_MODELS.map((m) => [m.id, m.score]));

export function imageLadderScore(engineId: string): number {
  return SCORE_BY_ID.get(engineId) ?? 0;
}
