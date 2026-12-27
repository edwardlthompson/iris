import type { LadderModel } from "./model-ladder.js";

/** Capability profile for the single-model local llama.cpp server leg (S92-01 / brief S91-01). */
export type LegCapabilityProfile = {
  headless: boolean;
  streaming: boolean;
  toolApproval: boolean;
  imageInput: boolean;
  planMode: boolean;
  modelSelect: boolean;
  resume: boolean;
  costReporting: boolean;
  costPerTurnUsd: number;
  baseUrlOverride: boolean;
};

export const LLAMACPP_LEG_ID = "llamacpp" as const;
export const LLAMACPP_LEG_LABEL = "llama.cpp (local)" as const;

export const LLAMACPP_CAPABILITIES: Readonly<LegCapabilityProfile> = Object.freeze({
  headless: true,
  streaming: true,
  toolApproval: true,
  imageInput: false,
  planMode: false,
  modelSelect: false,
  resume: false,
  costReporting: true,
  costPerTurnUsd: 0,
  baseUrlOverride: false,
});

export type RegisteredLegEntry = {
  id: string;
  label: string;
  capabilities: Readonly<LegCapabilityProfile>;
  ready: boolean;
  singleModel: true;
};

/** Leg entry exposed to host leg listings. Serves exactly one loaded model at a time. */
export function llamacppLegEntry(ready = false): RegisteredLegEntry {
  return {
    id: LLAMACPP_LEG_ID,
    label: LLAMACPP_LEG_LABEL,
    capabilities: LLAMACPP_CAPABILITIES,
    ready,
    singleModel: true,
  };
}

/** Local llama.cpp turns always report $0. */
export function estimateLlamacppTurnCostUsd(promptTokens = 0, completionTokens = 0): number {
  void promptTokens;
  void completionTokens;
  return LLAMACPP_CAPABILITIES.costPerTurnUsd;
}

/** Minimal LadderModel descriptor for the currently loaded llama.cpp model. */
export function llamacppLadderModel(
  modelId: string,
  label: string,
  remainingPct = 100,
): LadderModel {
  return {
    id: modelId.startsWith("llamacpp:") ? modelId : `llamacpp:${modelId}`,
    leg: LLAMACPP_LEG_ID,
    level: "free",
    label,
    quota: LLAMACPP_LEG_ID,
    remainingPct,
  };
}
