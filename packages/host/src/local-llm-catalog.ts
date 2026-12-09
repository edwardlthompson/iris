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
  backrestScore: number;
  feasible: boolean;
  isBestFallback: boolean;
}

const CATALOG: Array<{
  id: string;
  label: string;
  vramGb: number;
  baseBackrest: number;
}> = [
  // 32B Q4 weights are about 19.9 GB before the context cache, so it needs more than a 24 GB card has free.
  { id: "qwen2.5-coder:32b", label: "Qwen 2.5 Coder 32B", vramGb: 22, baseBackrest: 88.4 },
  { id: "qwen2.5-coder:14b", label: "Qwen 2.5 Coder 14B", vramGb: 12, baseBackrest: 82.1 },
  { id: "deepseek-r1:14b", label: "DeepSeek R1 14B", vramGb: 12, baseBackrest: 79.5 },
  { id: "phi4:14b", label: "Phi-4 14B", vramGb: 11, baseBackrest: 76.2 },
  { id: "gemma3:12b", label: "Gemma 3 12B", vramGb: 10, baseBackrest: 74.8 },
  { id: "qwen2.5-coder:7b", label: "Qwen 2.5 Coder 7B", vramGb: 6.5, baseBackrest: 71.0 },
  { id: "llama3.2:3b", label: "Llama 3.2 3B", vramGb: 3.5, baseBackrest: 61.5 },
];

/** CPU-only runs need system RAM for the weights plus working memory. */
const RAM_HEADROOM_GB = 4;

/**
 * Whether a model can load on this machine. With a discrete GPU the card's FREE memory decides, because
 * other programs hold part of it and CPU offload of a model this size is too slow to use. Without a GPU
 * the system RAM decides.
 */
export function modelFits(needGb: number, hw: HardwareReport): boolean {
  const gpu = hw.gpu;
  const totalMb = gpu?.vramTotalMb ?? null;
  if (gpu && totalMb) {
    const freeMb = gpu.vramFreeMb ?? totalMb;
    return freeMb / 1024 >= needGb;
  }
  const ramGb = (hw.ramMb || 8192) / 1024;
  const budget = hw.unifiedMemory ? ramGb * 0.75 : ramGb;
  return budget >= needGb + RAM_HEADROOM_GB;
}

/** List local LLMs filtered by hardware feasibility and sorted highest-to-lowest by Backrest score. */
export function listFeasibleLocalModels(
  hw: HardwareReport,
  includeInfeasible = false,
): LocalLlmEntry[] {
  const scores = readHarnessScores() as Record<
    string,
    { passRate?: number; passes?: number; runs?: number }
  >;
  const ranked = CATALOG.map((m) => {
    const sb = Object.entries(scores || {}).find(([k]) => k.includes(m.id))?.[1];
    const rate = sb?.passRate ?? (sb?.runs ? (sb.passes || 0) / sb.runs : undefined);
    const backrestScore = rate != null ? Number((rate * 100).toFixed(1)) : m.baseBackrest;
    return {
      id: m.id,
      label: m.label,
      vramGb: m.vramGb,
      ramGb: Number((m.vramGb + RAM_HEADROOM_GB).toFixed(1)),
      backrestScore,
      feasible: modelFits(m.vramGb, hw),
      isBestFallback: false,
    };
  })
    .filter((m) => includeInfeasible || m.feasible)
    // Models that fit come first, then the rest, each group highest Backrest first.
    .sort((a, b) => Number(b.feasible) - Number(a.feasible) || b.backrestScore - a.backrestScore);

  const first = ranked.find((m) => m.feasible);
  if (first) first.isBestFallback = true;
  return ranked;
}

/** Pick the top feasible local model as fallback when cloud/subscription agents are out of tokens. */
export function pickTokenExhaustedFallback(hw: HardwareReport): LocalLlmEntry | null {
  return listFeasibleLocalModels(hw, false).find((m) => m.isBestFallback) || null;
}
