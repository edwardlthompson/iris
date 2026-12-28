/**
 * Quant-to-VRAM fit estimator with MoE active-parameter bandwidth handling (S93-02 / brief S92-02).
 * Pattern adapted from AlexsJones/llmfit (MIT, commit 055221ae6cadc70e3a9dd513eef2ebc544cf7073; see NOTICE).
 */

export const DEFAULT_KV_OVERHEAD_GB = 2.0;
/** Minimum CUDA compute capability required by vLLM (Volta+, llmfit v1.1.28 / PR #1461). */
export const MIN_VLLM_COMPUTE_CAPABILITY = 7.0;

/** Total usable VRAM across Windows/Linux multi-GPU setups (llmfit v1.1.28). */
export function effectiveMultiGpuVramGb(perGpuVramGb: number, gpuCount = 1): number {
  const count = Number.isFinite(gpuCount) && gpuCount >= 1 ? Math.floor(gpuCount) : 1;
  return Math.max(0, Math.round(perGpuVramGb * count * 10) / 10);
}

export const QUANT_BYTES_PER_PARAM: Readonly<Record<string, number>> = Object.freeze({
  F32: 4.0,
  F16: 2.0,
  BF16: 2.0,
  Q8_0: 1.06,
  Q6_K: 0.82,
  Q5_K_M: 0.7,
  Q5_K_S: 0.68,
  Q4_K_M: 0.58,
  "UD-Q4_K_XL": 0.56,
  "UD-Q3_K_XL": 0.45,
  Q4_K_S: 0.55,
  Q4_0: 0.52,
  IQ4_XS: 0.5,
  IQ3_M: 0.42,
  IQ3_XXS: 0.38,
  IQ2_M: 0.34,
  IQ2_XXS: 0.27,
});

export type LocalFitInput = {
  paramsB: number;
  activeParamsB?: number | undefined;
  quant: string;
  kvCacheGb?: number | undefined;
  backend?: "llamacpp" | "vllm" | "ollama" | undefined;
  computeCapability?: number | undefined;
  gpuCount?: number | undefined;
};

export type LocalFitResult =
  | {
      ok: true;
      fits: boolean;
      offload: boolean;
      requiredVramGb: number;
      activeVramGb: number;
      totalWeightsGb: number;
      minFreeVramGb: number;
      effectiveVramGb: number;
    }
  | { ok: false; reason: string };

/** Estimates VRAM fit for a model and quant. MoE models use activeParamsB for the offload/bandwidth floor. */
export function fitsLocalVram(model: LocalFitInput, availableVramGb: number): LocalFitResult {
  const bpp = QUANT_BYTES_PER_PARAM[model.quant];
  if (bpp === undefined) {
    return { ok: false, reason: `Unknown quant: ${model.quant}` };
  }
  if (
    model.backend === "vllm" &&
    typeof model.computeCapability === "number" &&
    model.computeCapability < MIN_VLLM_COMPUTE_CAPABILITY
  ) {
    return {
      ok: false,
      reason: `vLLM requires CUDA compute capability >= ${MIN_VLLM_COMPUTE_CAPABILITY.toFixed(1)} (Volta+); got ${model.computeCapability}.`,
    };
  }
  const effectiveVramGb = effectiveMultiGpuVramGb(availableVramGb, model.gpuCount);
  const kvGb = model.kvCacheGb ?? DEFAULT_KV_OVERHEAD_GB;
  const totalWeightsGb = model.paramsB * bpp;
  const requiredVramGb = Math.round((totalWeightsGb + kvGb) * 10) / 10;
  const activeParams =
    typeof model.activeParamsB === "number" && model.activeParamsB > 0
      ? model.activeParamsB
      : model.paramsB;
  const activeVramGb = Math.round((activeParams * bpp + kvGb) * 10) / 10;
  const isMoe = activeParams < model.paramsB;
  if (requiredVramGb <= effectiveVramGb) {
    return {
      ok: true,
      fits: true,
      offload: false,
      requiredVramGb,
      activeVramGb,
      totalWeightsGb: Math.round(totalWeightsGb * 10) / 10,
      minFreeVramGb: Math.ceil(requiredVramGb),
      effectiveVramGb,
    };
  }
  if (isMoe && activeVramGb <= effectiveVramGb) {
    return {
      ok: true,
      fits: true,
      offload: true,
      requiredVramGb,
      activeVramGb,
      totalWeightsGb: Math.round(totalWeightsGb * 10) / 10,
      minFreeVramGb: Math.ceil(activeVramGb),
      effectiveVramGb,
    };
  }
  return {
    ok: true,
    fits: false,
    offload: false,
    requiredVramGb,
    activeVramGb,
    totalWeightsGb: Math.round(totalWeightsGb * 10) / 10,
    minFreeVramGb: Math.ceil(isMoe ? activeVramGb : requiredVramGb),
    effectiveVramGb,
  };
}
