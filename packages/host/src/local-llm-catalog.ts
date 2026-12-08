import { readHarnessScores } from "./self-bench.js";
import type { HardwareReport } from "./image-hardware.js";
export { installLocalModel } from "./local-llm-install.js";

export interface LocalLlmEntry {
  id: string;
  label: string;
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
  ramGb: number;
  baseBackrest: number;
}> = [
  {
    id: "qwen2.5-coder:32b",
    label: "Qwen 2.5 Coder 32B",
    vramGb: 20,
    ramGb: 24,
    baseBackrest: 88.4,
  },
  {
    id: "qwen2.5-coder:14b",
    label: "Qwen 2.5 Coder 14B",
    vramGb: 10,
    ramGb: 16,
    baseBackrest: 82.1,
  },
  { id: "deepseek-r1:14b", label: "DeepSeek R1 14B", vramGb: 10, ramGb: 16, baseBackrest: 79.5 },
  { id: "phi4:14b", label: "Phi-4 14B", vramGb: 9, ramGb: 16, baseBackrest: 76.2 },
  { id: "gemma3:12b", label: "Gemma 3 12B", vramGb: 8, ramGb: 12, baseBackrest: 74.8 },
  { id: "qwen2.5-coder:7b", label: "Qwen 2.5 Coder 7B", vramGb: 5.5, ramGb: 8, baseBackrest: 71.0 },
  { id: "llama3.2:3b", label: "Llama 3.2 3B", vramGb: 2.5, ramGb: 4, baseBackrest: 61.5 },
];

/** List local LLMs filtered by hardware feasibility and sorted highest-to-lowest by Backrest score. */
export function listFeasibleLocalModels(
  hw: HardwareReport,
  includeInfeasible = false,
): LocalLlmEntry[] {
  const gpuGb = hw.gpu?.vramTotalMb ? hw.gpu.vramTotalMb / 1024 : 0;
  const ramGb = (hw.ramMb || 8192) / 1024;
  const scores = readHarnessScores() as Record<
    string,
    { passRate?: number; passes?: number; runs?: number }
  >;
  const ranked = CATALOG.map((m) => {
    const sb = Object.entries(scores || {}).find(([k]) => k.includes(m.id))?.[1];
    const rate = sb?.passRate ?? (sb?.runs ? (sb.passes || 0) / sb.runs : undefined);
    const backrestScore = rate != null ? Number((rate * 100).toFixed(1)) : m.baseBackrest;
    const feasible = gpuGb >= m.vramGb || ramGb >= m.ramGb;
    return {
      id: m.id,
      label: m.label,
      vramGb: m.vramGb,
      ramGb: m.ramGb,
      backrestScore,
      feasible,
      isBestFallback: false,
    };
  })
    .filter((m) => includeInfeasible || m.feasible)
    .sort((a, b) => b.backrestScore - a.backrestScore);

  const first = ranked.find((m) => m.feasible);
  if (first) first.isBestFallback = true;
  return ranked;
}

/** Pick the top feasible local model as fallback when cloud/subscription agents are out of tokens. */
export function pickTokenExhaustedFallback(hw: HardwareReport): LocalLlmEntry | null {
  return listFeasibleLocalModels(hw, false).find((m) => m.isBestFallback) || null;
}
