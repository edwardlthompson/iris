/**
 * Official GGUF model maker registry, auxiliary draft-head filter, and shared-memory sizing.
 * Rules ported from Andyyyy64/whichllm v0.6.12 (MIT; PR #372, #370, #353/#354; see NOTICE).
 */

/**
 * Official makers whose safetensors repos reliably have GGUF uploads runnable in llama.cpp.
 * Includes the 10 orgs added in whichllm v0.6.12 (#372) so models like Muse Glimmer 1.5,
 * Inkling 2 Mini, Ling 3.2 Air, Nanbeige 4.3, K2-Horizon, and MiniCPM5 are not dropped as FP16.
 */
export const OFFICIAL_GGUF_MAKERS: ReadonlySet<string> = new Set([
  "meta-llama",
  "meta-models",
  "qwen",
  "google",
  "mistralai",
  "deepseek-ai",
  "allenai",
  "ibm-granite",
  "stepfun-ai",
  "thinkingmachines",
  "inclusionai",
  "nanbeige",
  "tencent",
  "ifm",
  "liquidai",
  "openbmb",
  "reflection",
  "coherelabs",
]);

/** Architectures with no mainline llama.cpp support yet (Inkling 1; Inkling 2 runs). */
const NO_LLAMA_CPP_ARCHITECTURES: ReadonlySet<string> = new Set(["inkling"]);

const DRAFT_NAME_RE = /dflash|(?:^|[-_.])draft(?:[-_.]|$)/i;
const HEAD_ONLY_NAME_RE = /dspark|dspine/i;
const HEAD_ONLY_ARCH_RE = /draft|dflash|dspark|dspine|assistantmodel/i;
const DIFFUSION_RE = /diffusion|(?:^|[-_/])(llada|dream-v\d)/i;

/** True when `modelId` belongs to a known official maker whose GGUF variants can be sized/ranked. */
export function isOfficialGgufMaker(modelId: string): boolean {
  const slash = modelId.indexOf("/");
  if (slash <= 0) return false;
  return OFFICIAL_GGUF_MAKERS.has(modelId.slice(0, slash).trim().toLowerCase());
}

/**
 * True for auxiliary draft heads (DFlash, DSpark/DSpine2 without bundled GGUF) or diffusion models
 * that llama.cpp cannot rank/serve as standalone chat models (whichllm v0.6.12 #372).
 */
export function isAuxiliaryDraftHead(
  modelId: string,
  opts: { hasGgufVariants?: boolean; architecture?: string; tags?: readonly string[] } = {},
): boolean {
  const name = modelId.includes("/") ? modelId.slice(modelId.lastIndexOf("/") + 1) : modelId;
  if (DRAFT_NAME_RE.test(name) || DIFFUSION_RE.test(name)) return true;
  if (
    !opts.hasGgufVariants &&
    (HEAD_ONLY_NAME_RE.test(name) || HEAD_ONLY_ARCH_RE.test(opts.architecture ?? ""))
  ) {
    return true;
  }
  return Boolean(opts.tags?.some((t) => t.toLowerCase().includes("diffusion")));
}

/** True when an architecture still lacks mainline llama.cpp support (whichllm v0.6.12). */
export function isUnsupportedLlamaCppArch(architecture?: string | null): boolean {
  return Boolean(architecture && NO_LLAMA_CPP_ARCHITECTURES.has(architecture.trim().toLowerCase()));
}

/**
 * Effective memory pool in GB without double-counting unified memory (16 GB Macs, #370) or
 * over-claiming system RAM on AMD integrated GPUs (#353/#354).
 */
export function effectiveSharedMemoryGb(input: {
  ramGb: number;
  dedicatedVramGb?: number;
  mappedGpuGb?: number;
  unifiedMemory?: boolean;
}): number {
  const ram = Math.max(0, Number.isFinite(input.ramGb) ? input.ramGb : 0);
  const dedicated = Math.max(
    0,
    Number.isFinite(input.dedicatedVramGb) ? (input.dedicatedVramGb ?? 0) : 0,
  );
  const mapped = Math.max(0, Number.isFinite(input.mappedGpuGb) ? (input.mappedGpuGb ?? 0) : 0);
  if (dedicated > 0) return Math.round(dedicated * 10) / 10;
  if (input.unifiedMemory) return Math.round(ram * 10) / 10;
  if (mapped > 0) return Math.round(Math.min(mapped, ram) * 10) / 10;
  return 0;
}
