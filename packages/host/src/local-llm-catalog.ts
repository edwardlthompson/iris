import { readHarnessScores } from "./self-bench.js";
import type { HardwareReport } from "./image-hardware.js";
export { installLocalModel } from "./local-llm-install.js";
export { uninstallLocalModel } from "./local-llm-install.js";

export interface LocalLlmEntry {
  id: string;
  label: string;
  /** Video memory the model needs to load fully on the GPU: weights plus context cache, not the file size. */
  vramGb: number;
  ramGb: number;
  /** Approximate disk footprint in GB for the pulled weights. */
  diskGb: number;
  /** Total parameter count in billions (parsed from model label when not explicit). */
  paramsB?: number;
  /** Human-readable parameter label (e.g. "35B-A3B", "27B", "30B"). */
  paramsLabel?: string;
  backrestScore: number;
  /** Live Artificial Analysis coding score when listed on AA; null when unrated. */
  aaScore?: number | null;
  /** Canonical AA lookup key for matching live benchmark ladders. */
  aaKey?: string;
  /** Set for uncensored or abliterated models so the UI renders a red badge next to the name. */
  uncensored?: "Uncensored" | "Abliterated";
  /** Where the model is pulled from (Ollama registry vs Hugging Face GGUF via `hf.co/...`). */
  source?: "ollama" | "huggingface";
  feasible: boolean;
  isBestFallback: boolean;
}

type CatalogSeed = {
  id: string;
  label: string;
  vramGb: number;
  diskGb: number;
  baseBackrest: number;
  aaKey?: string;
  /** Published AA Coding Agent Index score when live snapshot has not ingested the release yet. */
  fallbackAaScore?: number;
  uncensored?: "Uncensored" | "Abliterated";
  source?: "ollama" | "huggingface";
};

const CATALOG: CatalogSeed[] = [
  // Top benchmarked & HF GGUF models (Ollama supports `ollama pull hf.co/<owner>/<repo>` natively).
  {
    id: "hf.co/unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF",
    label: "Mistral 5 Nano (95B-A7B Preview)",
    vramGb: 32,
    diskGb: 28.0,
    baseBackrest: 89.8,
    aaKey: "mistral 5 nano",
    fallbackAaScore: 31.1,
    source: "huggingface",
  },
  {
    id: "hf.co/davidondrej/Qwen4-35B-A3B-Cloudroom-GGUF",
    label: "Qwen 4 35B-A3B (Cloudroom GGUF)",
    vramGb: 20,
    diskGb: 19.5,
    baseBackrest: 92.5,
    aaKey: "qwen 4 35b a 3b",
    source: "huggingface",
  },
  {
    id: "qwen3.5:35b-a3b",
    label: "Qwen 3.5 35B-A3B",
    vramGb: 20,
    diskGb: 20.0,
    baseBackrest: 90.2,
    aaKey: "qwen 3 5 35b a 3b",
    source: "ollama",
  },
  {
    id: "gemma4:26b-a4b",
    label: "Gemma 4 26B-A4B",
    vramGb: 16,
    diskGb: 15.5,
    baseBackrest: 89.4,
    aaKey: "gemma 4 26b a 4b",
    source: "ollama",
  },
  // 32B Q4 weights are about 19.9 GB before the context cache, so it needs more than ~20 GB free.
  {
    id: "qwen2.5-coder:32b",
    label: "Qwen 2.5 Coder 32B",
    vramGb: 22,
    diskGb: 19.9,
    baseBackrest: 88.4,
    source: "ollama",
  },
  // Qwen 3.6 27B replaces Qwen 3.5 27B on the owner's request. Its size is the smallest 4-bit build on Hugging Face (IQ4_XS,
  // 15.4 GB). Its Backrest score is the Qwen 3.5 estimate until Backrest rates this model.
  {
    id: "hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS",
    label: "Qwen 3.6 27B",
    vramGb: 18,
    diskGb: 15.4,
    baseBackrest: 87.8,
    aaKey: "qwen 3 6 27b",
    source: "huggingface",
  },
  {
    id: "qwen2.5-coder:14b",
    label: "Qwen 2.5 Coder 14B",
    vramGb: 12,
    diskGb: 9.0,
    baseBackrest: 82.1,
    source: "ollama",
  },
  {
    id: "deepseek-r1:14b",
    label: "DeepSeek R1 14B",
    vramGb: 12,
    diskGb: 9.0,
    baseBackrest: 79.5,
    source: "ollama",
  },
  {
    id: "phi4:14b",
    label: "Phi-4 14B",
    vramGb: 11,
    diskGb: 9.1,
    baseBackrest: 76.2,
    source: "ollama",
  },
  {
    id: "gemma3:12b",
    label: "Gemma 3 12B",
    vramGb: 10,
    diskGb: 8.1,
    baseBackrest: 74.8,
    source: "ollama",
  },
  {
    id: "qwen2.5-coder:7b",
    label: "Qwen 2.5 Coder 7B",
    vramGb: 6.5,
    diskGb: 4.7,
    baseBackrest: 71.0,
    source: "ollama",
  },
  {
    id: "llama3.2:3b",
    label: "Llama 3.2 3B",
    vramGb: 3.5,
    diskGb: 2.0,
    baseBackrest: 61.5,
    source: "ollama",
  },
  // Uncensored & Abliterated models (always surface the top feasible one even if unrated on AA).
  {
    id: "hf.co/aimlapi/NemoChonk-Nano-95B-A7B-Uncensored-GGUF",
    label: "Mistral 5 Nano (95B-A7B)",
    vramGb: 32,
    diskGb: 28.0,
    baseBackrest: 88.0,
    uncensored: "Uncensored",
    source: "huggingface",
  },
  {
    id: "hf.co/mlabonne/Qwen3.5-27B-abliterated-GGUF",
    label: "Qwen 3.5 27B (abliterated)",
    vramGb: 18,
    diskGb: 17.5,
    baseBackrest: 86.5,
    uncensored: "Abliterated",
    source: "huggingface",
  },
  {
    id: "hf.co/bartowski/huihui_ai_Qwen2.5-Coder-32B-Instruct-abliterated-GGUF",
    label: "Qwen 2.5 Coder 32B",
    vramGb: 22,
    diskGb: 19.9,
    baseBackrest: 86.0,
    uncensored: "Abliterated",
    source: "huggingface",
  },
  {
    id: "dolphin3:8b",
    label: "Dolphin 3 8B",
    vramGb: 6,
    diskGb: 4.9,
    baseBackrest: 70.5,
    uncensored: "Uncensored",
    source: "ollama",
  },
  {
    id: "hf.co/mlabonne/Meta-Llama-3.1-8B-Instruct-abliterated-GGUF",
    label: "Llama 3.1 8B",
    vramGb: 6,
    diskGb: 4.9,
    baseBackrest: 68.5,
    uncensored: "Abliterated",
    source: "huggingface",
  },
];

/** Look up catalog metadata for an installed Ollama / HF GGUF model tag. */
export function findLocalCatalogEntry(tag: string): CatalogSeed | undefined {
  const clean = tag
    .trim()
    .toLowerCase()
    .replace(/:latest$/, "");
  return CATALOG.find(
    (m) =>
      m.id.toLowerCase() === clean ||
      m.id.toLowerCase() === tag.trim().toLowerCase() ||
      (m.aaKey && clean.includes(m.aaKey.replace(/\s+/g, ""))),
  );
}

/** CPU-only runs need system RAM for the weights plus working memory. */
const RAM_HEADROOM_GB = 4;

/**
 * Whether a model can load on this machine. With a discrete GPU the card's total VRAM decides (optimal
 * conditions), because Ollama automatically unloads any currently resident model when switching. Without
 * a GPU the system RAM decides.
 */
export function modelFits(needGb: number, hw: HardwareReport): boolean {
  const gpu = hw.gpu;
  const totalMb = gpu?.vramTotalMb ?? null;
  if (gpu && totalMb) {
    return totalMb / 1024 >= needGb;
  }
  const ramGb = (hw.ramMb || 8192) / 1024;
  const budget = hw.unifiedMemory ? ramGb * 0.75 : ramGb;
  return budget >= needGb + RAM_HEADROOM_GB;
}

/**
 * List local LLMs filtered by hardware feasibility and sorted highest-to-lowest by score.
 * Live AA coding scores boost rated models, while the top feasible Uncensored/Abliterated model
 * is always retained even when unrated on AA.
 */
function parseCatalogParams(label: string): { paramsB?: number; paramsLabel?: string } {
  const m = /(\d+(?:\.\d+)?)\s*B(?:-A(\d+(?:\.\d+)?)B)?/i.exec(label);
  if (!m?.[1]) return {};
  const total = Number(m[1]);
  const labelOut = m[2] ? `${m[1]}B-A${m[2]}B` : `${m[1]}B`;
  return { ...(Number.isFinite(total) ? { paramsB: total } : {}), paramsLabel: labelOut };
}

export function listFeasibleLocalModels(
  hw: HardwareReport,
  includeInfeasible = false,
  aaCodingScores?: Record<string, number>,
): LocalLlmEntry[] {
  const scores = readHarnessScores() as Record<
    string,
    { passRate?: number; passes?: number; runs?: number }
  >;
  const ranked = CATALOG.map((m) => {
    const sb = Object.entries(scores || {}).find(([k]) => k.includes(m.id))?.[1];
    const rate = sb?.passRate ?? (sb?.runs ? (sb.passes || 0) / sb.runs : undefined);
    const aaScore =
      (m.aaKey && aaCodingScores ? aaCodingScores[m.aaKey] : undefined) ??
      m.fallbackAaScore ??
      null;
    // Live AA coding score outranks static Backrest estimates when both exist, while keeping Backrest scale for unrated models.
    const backrestScore = rate != null ? Number((rate * 100).toFixed(1)) : m.baseBackrest;
    return {
      id: m.id,
      label: m.label,
      vramGb: m.vramGb,
      ramGb: Number((m.vramGb + RAM_HEADROOM_GB).toFixed(1)),
      diskGb: m.diskGb,
      ...parseCatalogParams(m.label),
      backrestScore,
      ...(aaScore !== null ? { aaScore } : {}),
      ...(m.aaKey ? { aaKey: m.aaKey } : {}),
      ...(m.uncensored ? { uncensored: m.uncensored } : {}),
      ...(m.source ? { source: m.source } : {}),
      feasible: modelFits(m.vramGb, hw),
      isBestFallback: false,
    };
  })
    .filter((m) => includeInfeasible || m.feasible)
    // Models that fit come first, then highest AA score to lowest, with Backrest score as secondary sort.
    .sort(
      (a, b) =>
        Number(b.feasible) - Number(a.feasible) ||
        (b.aaScore ?? -1) - (a.aaScore ?? -1) ||
        b.backrestScore - a.backrestScore,
    );

  const first = ranked.find((m) => m.feasible);
  if (first) first.isBestFallback = true;
  return ranked;
}

/**
 * Checks whether a higher-scoring feasible local model exists that is not yet installed,
 * so Iris can notify the user to install and enable it.
 */
export function findBetterLocalModelUpgrade(
  hw: HardwareReport,
  installedTags: string[],
  aaCodingScores?: Record<string, number>,
): { currentBest: LocalLlmEntry | null; recommended: LocalLlmEntry } | null {
  const installed = new Set(installedTags.map((t) => t.toLowerCase()));
  const feasible = listFeasibleLocalModels(hw, false, aaCodingScores);
  if (feasible.length === 0) return null;
  const rankScore = (m: LocalLlmEntry) => (m.aaScore ?? -1) * 1000 + m.backrestScore;
  const installedFeasible = feasible.filter((m) => installed.has(m.id.toLowerCase()));
  const currentBest = installedFeasible[0] ?? null;
  const top = feasible[0]!;
  if (installed.has(top.id.toLowerCase())) return null;
  if (!currentBest || rankScore(top) > rankScore(currentBest)) {
    return { currentBest, recommended: top };
  }
  return null;
}

/** Pick the top feasible local model as fallback when cloud/subscription agents are out of tokens. */
export function pickTokenExhaustedFallback(hw: HardwareReport): LocalLlmEntry | null {
  return listFeasibleLocalModels(hw, false).find((m) => m.isBestFallback) || null;
}
