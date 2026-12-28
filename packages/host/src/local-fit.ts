/**
 * Quant-to-VRAM fit estimator with MoE active-parameter bandwidth handling (S93-02 / brief S92-02).
 * Pattern adapted from AlexsJones/llmfit (MIT, commit 055221ae6cadc70e3a9dd513eef2ebc544cf7073; see NOTICE).
 */

export const DEFAULT_KV_OVERHEAD_GB = 2.0;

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
    }
  | { ok: false; reason: string };

/** Estimates VRAM fit for a model and quant. MoE models use activeParamsB for the offload/bandwidth floor. */
export function fitsLocalVram(model: LocalFitInput, availableVramGb: number): LocalFitResult {
  const bpp = QUANT_BYTES_PER_PARAM[model.quant];
  if (bpp === undefined) {
    return { ok: false, reason: `Unknown quant: ${model.quant}` };
  }
  const kvGb = model.kvCacheGb ?? DEFAULT_KV_OVERHEAD_GB;
  const totalWeightsGb = model.paramsB * bpp;
  const requiredVramGb = Math.round((totalWeightsGb + kvGb) * 10) / 10;
  const activeParams =
    typeof model.activeParamsB === "number" && model.activeParamsB > 0
      ? model.activeParamsB
      : model.paramsB;
  const activeVramGb = Math.round((activeParams * bpp + kvGb) * 10) / 10;
  const isMoe = activeParams < model.paramsB;
  if (requiredVramGb <= availableVramGb) {
    return {
      ok: true,
      fits: true,
      offload: false,
      requiredVramGb,
      activeVramGb,
      totalWeightsGb: Math.round(totalWeightsGb * 10) / 10,
      minFreeVramGb: Math.ceil(requiredVramGb),
    };
  }
  if (isMoe && activeVramGb <= availableVramGb) {
    return {
      ok: true,
      fits: true,
      offload: true,
      requiredVramGb,
      activeVramGb,
      totalWeightsGb: Math.round(totalWeightsGb * 10) / 10,
      minFreeVramGb: Math.ceil(activeVramGb),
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
  };
}
