/**
 * Dynamic hardware + model-metadata budgeter for local inference (#160).
 * Works on ANY host (NVIDIA, AMD ROCm/Windows CIM, Apple Silicon unified memory, or CPU-only)
 * without hardcoded GPU sizes or model names.
 */

import os from "node:os";
import {
  defaultRunner,
  probeHardware,
  type CommandRunner,
  type GpuInfo,
  type HardwareReport,
} from "./image-hardware.js";

export type LocalBackendMode = "gpu" | "unified" | "cpu";

export type OllamaModelMeta = {
  model: string;
  sizeBytes: number | null;
  loadedSizeBytes: number | null;
  loadedVramBytes: number | null;
  loadedContextLength: number | null;
  nativeContextLength: number | null;
  parameterBillions: number | null;
  capabilities: string[];
  supportsThinking: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  defaultTemperature: number | null;
  defaultPresencePenalty: number | null;
  defaultTopK: number | null;
  defaultTopP: number | null;
  /** Fraction of layers that allocate a full KV cache (e.g. 0.25 for hybrid recurrent/attention models). */
  fullAttentionRatio?: number | null;
  /** Ratio of KV heads to query heads when exposed by Ollama model_info (GQA). */
  kvHeadRatio?: number | null;
};

export type DynamicLocalBudget = {
  mode: LocalBackendMode;
  availableBudgetMb: number;
  estimatedWeightsMb: number;
  numCtx: number;
  keepAlive: string;
  numPredict: number;
  temperatureAct: number;
  temperaturePlan: number;
  presencePenalty: number;
  thinkSupported: boolean;
  thinkForAct: boolean;
  thinkForPlan: boolean;
  preTokenTimeoutMs: number;
  streamIdleMs: number;
  compactChars: number;
  targetChars: number;
  historyChars: number;
  keepTail: number;
  toolsReserveTokens: number;
  /** Conservative chars/token for code, JSON, and diffs. */
  charsPerToken: number;
  reason: string;
};

export const LOCAL_CHARS_PER_TOKEN = 2.2;
const DEFAULT_WEIGHTS_MB = 6_144;
const DEFAULT_NATIVE_CTX = 32_768;
const MODEL_CACHE_TTL_MS = 30_000;
const HW_CACHE_TTL_MS = 15_000;

const metaCache = new Map<string, { at: number; meta: OllamaModelMeta }>();
let hwCache: { at: number; report: HardwareReport; ramFreeMb: number } | null = null;

export function clearLocalBudgetCaches(): void {
  metaCache.clear();
  hwCache = null;
}

function parseParamBillions(text: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*B\b/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseModelfileParam(paramsText: string | undefined, key: string): number | null {
  if (!paramsText) return null;
  const re = new RegExp(`^\\s*${key}\\s+(-?\\d+(?:\\.\\d+)?)\\b`, "im");
  const m = re.exec(paramsText);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function parseWindowsGpuCimJson(out: string): GpuInfo | null {
  const trimmed = out.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    let best: GpuInfo | null = null;
    for (const row of rows) {
      const r = row as { Name?: string; AdapterRAM?: number };
      const name = typeof r.Name === "string" ? r.Name.trim() : null;
      const ramBytes = typeof r.AdapterRAM === "number" && r.AdapterRAM > 0 ? r.AdapterRAM : null;
      // Skip WMI uint32-wrapped 4 GiB placeholders when no real value is reliable.
      const vramTotalMb =
        ramBytes && ramBytes < 4_293_000_000 ? Math.round(ramBytes / 1_048_576) : null;
      const vendor: GpuInfo["vendor"] = /nvidia|geforce|rtx|gtx/i.test(name ?? "")
        ? "nvidia"
        : /amd|radeon/i.test(name ?? "")
          ? "amd"
          : "unknown";
      if (!best || (vramTotalMb ?? 0) > (best.vramTotalMb ?? 0)) {
        best = { vendor, name, vramTotalMb, vramFreeMb: null };
      }
    }
    return best;
  } catch {
    return null;
  }
}

export async function probeHostHardwareLive(
  run: CommandRunner = defaultRunner,
  now: () => number = Date.now,
): Promise<{ report: HardwareReport; ramFreeMb: number }> {
  if (hwCache && now() - hwCache.at < HW_CACHE_TTL_MS && !process.env.VITEST) {
    return hwCache;
  }
  const report = await probeHardware({ run, now });
  if (!report.gpu && process.platform === "win32" && !process.env.VITEST) {
    const cim = await run("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress",
    ]);
    report.gpu = parseWindowsGpuCimJson(cim);
  }
  const ramFreeMb = Math.round(os.freemem() / 1_048_576);
  const entry = { at: now(), report, ramFreeMb };
  if (!process.env.VITEST) hwCache = entry;
  return entry;
}

export async function probeOllamaModelMeta(
  base: string,
  model: string,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<OllamaModelMeta> {
  const key = `${base}|${model}`;
  const cached = metaCache.get(key);
  if (cached && now() - cached.at < MODEL_CACHE_TTL_MS && !process.env.VITEST) {
    return cached.meta;
  }
  const meta: OllamaModelMeta = {
    model,
    sizeBytes: null,
    loadedSizeBytes: null,
    loadedVramBytes: null,
    loadedContextLength: null,
    nativeContextLength: null,
    parameterBillions: parseParamBillions(model),
    capabilities: [],
    supportsThinking: false,
    supportsTools: false,
    supportsVision: false,
    defaultTemperature: null,
    defaultPresencePenalty: null,
    defaultTopK: null,
    defaultTopP: null,
  };

  await Promise.all([
    fetchImpl(`${base}/api/ps`, { signal: AbortSignal.timeout(1_800) })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as {
          models?: Array<{
            name?: string;
            model?: string;
            size?: number;
            size_vram?: number;
            context_length?: number;
          }>;
        };
        const hit = body.models?.find((m) => m.name === model || m.model === model);
        if (!hit) return;
        if (typeof hit.size === "number") meta.loadedSizeBytes = hit.size;
        if (typeof hit.size_vram === "number") meta.loadedVramBytes = hit.size_vram;
        if (typeof hit.context_length === "number" && hit.context_length >= 2_048) {
          meta.loadedContextLength = hit.context_length;
        }
      })
      .catch(() => {}),
    fetchImpl(`${base}/api/tags`, { signal: AbortSignal.timeout(1_800) })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as {
          models?: Array<{ name?: string; model?: string; size?: number }>;
        };
        const hit = body.models?.find((m) => m.name === model || m.model === model);
        if (hit && typeof hit.size === "number" && hit.size > 0) {
          meta.sizeBytes = hit.size;
        }
      })
      .catch(() => {}),
    fetchImpl(`${base}/api/show`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
      signal: AbortSignal.timeout(2_500),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as {
          capabilities?: string[];
          parameters?: string;
          details?: { parameter_size?: string };
          model_info?: Record<string, unknown>;
        };
        if (Array.isArray(body.capabilities)) {
          meta.capabilities = body.capabilities.map((c) => String(c).toLowerCase());
          meta.supportsThinking = meta.capabilities.includes("thinking");
          meta.supportsTools = meta.capabilities.includes("tools");
          meta.supportsVision = meta.capabilities.includes("vision");
        }
        if (body.details?.parameter_size) {
          meta.parameterBillions =
            parseParamBillions(body.details.parameter_size) ?? meta.parameterBillions;
        }
        if (body.model_info && typeof body.model_info === "object") {
          let headCount: number | null = null;
          let headCountKv: number | null = null;
          for (const [k, v] of Object.entries(body.model_info)) {
            if (k.endsWith(".context_length") && typeof v === "number" && v >= 2_048) {
              meta.nativeContextLength = v;
            } else if (k.endsWith(".attention.recurrent_layers") && Array.isArray(v) && v.length) {
              const kvLayers = v.filter((x) => x === false).length;
              meta.fullAttentionRatio = Math.max(0.1, Math.min(1, kvLayers / v.length));
            } else if (
              meta.fullAttentionRatio == null &&
              k.endsWith(".full_attention_interval") &&
              typeof v === "number" &&
              v > 1
            ) {
              meta.fullAttentionRatio = Math.max(0.1, Math.min(1, 1 / v));
            } else if (k.endsWith(".attention.head_count") && typeof v === "number" && v > 0) {
              headCount = v;
            } else if (k.endsWith(".attention.head_count_kv") && typeof v === "number" && v > 0) {
              headCountKv = v;
            }
          }
          if (headCount && headCountKv && headCountKv < headCount) {
            meta.kvHeadRatio = Math.max(0.125, Math.min(1, headCountKv / headCount));
          }
        }
        meta.defaultTemperature = parseModelfileParam(body.parameters, "temperature");
        meta.defaultPresencePenalty = parseModelfileParam(body.parameters, "presence_penalty");
        meta.defaultTopK = parseModelfileParam(body.parameters, "top_k");
        meta.defaultTopP = parseModelfileParam(body.parameters, "top_p");
      })
      .catch(() => {}),
  ]);

  if (!process.env.VITEST) metaCache.set(key, { at: now(), meta });
  return meta;
}

function kvMbPer1kTokens(meta: OllamaModelMeta, env: NodeJS.ProcessEnv): number {
  const b = meta.parameterBillions ?? 14;
  // Base estimate for 1K tokens of dense full-attention KV cache at f16.
  const denseF16 = b >= 60 ? 320 : b >= 24 ? 192 : b >= 12 ? 128 : 64;
  const layerFactor =
    meta.fullAttentionRatio != null && Number.isFinite(meta.fullAttentionRatio)
      ? Math.max(0.1, Math.min(1, meta.fullAttentionRatio))
      : 1;
  // Only discount GQA moderately so we keep a safe overhead cushion for compute buffers.
  const gqaFactor =
    meta.kvHeadRatio != null && Number.isFinite(meta.kvHeadRatio)
      ? Math.max(0.65, Math.min(1, 0.55 + meta.kvHeadRatio * 0.45))
      : 1;
  const baseF16 = Math.max(32, Math.round(denseF16 * layerFactor * gqaFactor));
  const kvType = (env.OLLAMA_KV_CACHE_TYPE || "").toLowerCase();
  if (kvType.includes("q4")) return Math.round(baseF16 * 0.35);
  if (kvType.includes("q8")) return Math.round(baseF16 * 0.58);
  return baseF16;
}

function snapCtx(tokens: number, maxCtx: number): number {
  const capped = Math.min(tokens, maxCtx);
  for (const step of [32_768, 24_576, 16_384, 12_288, 8_192, 6_144, 4_096]) {
    if (capped >= step) return step;
  }
  return 4_096;
}

/**
 * Computes safe runtime parameters dynamically for ANY host hardware and model metadata.
 * Honors explicit `IRIS_OLLAMA_CTX` override when provided.
 */
export function computeDynamicLocalBudget(
  hw: HardwareReport,
  ramFreeMb: number,
  meta: OllamaModelMeta,
  env: NodeJS.ProcessEnv = process.env,
): DynamicLocalBudget {
  const alreadyVramMb = meta.loadedVramBytes ? Math.round(meta.loadedVramBytes / 1_048_576) : 0;
  const alreadyLoadedMb = meta.loadedSizeBytes ? Math.round(meta.loadedSizeBytes / 1_048_576) : 0;
  const isAlreadyFullyOnGpu =
    alreadyVramMb > 0 && alreadyLoadedMb > 0 && alreadyVramMb >= alreadyLoadedMb * 0.95;
  const diskWeightsMb = meta.sizeBytes ? Math.round(meta.sizeBytes / 1_048_576) : null;
  const estimatedWeightsMb = isAlreadyFullyOnGpu
    ? alreadyVramMb
    : (diskWeightsMb ??
      (meta.parameterBillions ? Math.round(meta.parameterBillions * 640) : DEFAULT_WEIGHTS_MB));
  const nativeCtx = Math.max(4_096, meta.nativeContextLength ?? DEFAULT_NATIVE_CTX);

  let mode: LocalBackendMode = "cpu";
  let availableBudgetMb = Math.max(2_048, Math.round((ramFreeMb + alreadyLoadedMb) * 0.65) - 1_536);
  let reason = "cpu-only/unknown-gpu";

  if (hw.unifiedMemory && hw.ramMb) {
    mode = "unified";
    const safeCap = Math.round(hw.ramMb * 0.72);
    availableBudgetMb = Math.max(
      2_048,
      Math.min(ramFreeMb + alreadyVramMb, safeCap) - Math.max(2_048, Math.round(hw.ramMb * 0.08)),
    );
    reason = `unified-mem(${hw.ramMb}MB)`;
  } else if (hw.gpu && hw.gpu.vramFreeMb !== null && hw.gpu.vramTotalMb !== null) {
    // vramFreeMb already excludes running desktop apps; reserve 6% (1–1.5 GiB) for sudden UI/browser spikes.
    const reserveMb = Math.max(1_024, Math.min(1_536, Math.round(hw.gpu.vramTotalMb * 0.06)));
    const gpuPoolMb = hw.gpu.vramFreeMb + alreadyVramMb - reserveMb;
    if (isAlreadyFullyOnGpu || gpuPoolMb >= estimatedWeightsMb + 512) {
      mode = "gpu";
      availableBudgetMb = isAlreadyFullyOnGpu
        ? Math.max(gpuPoolMb, alreadyVramMb + Math.max(0, hw.gpu.vramFreeMb - reserveMb))
        : gpuPoolMb;
      reason = `gpu(${hw.gpu.name ?? hw.gpu.vendor}, free=${hw.gpu.vramFreeMb}MB, loadedVram=${alreadyVramMb}MB, reserve=${reserveMb}MB)`;
    } else {
      mode = "cpu";
      availableBudgetMb = Math.max(2_048, Math.round((ramFreeMb + alreadyLoadedMb) * 0.65) - 1_536);
      reason = `gpu-spill-guard(free=${hw.gpu.vramFreeMb}MB, weights~${estimatedWeightsMb}MB)`;
    }
  } else if (hw.gpu && hw.gpu.vramTotalMb !== null && hw.gpu.vramTotalMb > 0) {
    const reserveMb = Math.max(1_024, Math.round(hw.gpu.vramTotalMb * 0.15));
    if (hw.gpu.vramTotalMb - reserveMb >= estimatedWeightsMb + 768) {
      mode = "gpu";
      availableBudgetMb = hw.gpu.vramTotalMb - reserveMb;
      reason = `gpu-total(${hw.gpu.name ?? hw.gpu.vendor}, total=${hw.gpu.vramTotalMb}MB)`;
    }
  }

  const headroomMb = availableBudgetMb - estimatedWeightsMb;
  const per1k = kvMbPer1kTokens(meta, env);
  const envCtx = Number(env.IRIS_OLLAMA_CTX || env.OLLAMA_CONTEXT_LENGTH);
  let numCtx: number;
  if (Number.isFinite(envCtx) && envCtx >= 2_048) {
    numCtx = Math.min(Math.floor(envCtx), nativeCtx);
    reason += `, env-ctx=${numCtx}`;
  } else if (mode === "cpu") {
    const cpuMax = headroomMb >= 8_192 ? 16_384 : headroomMb >= 3_072 ? 8_192 : 4_096;
    numCtx = snapCtx(cpuMax, Math.min(nativeCtx, 16_384));
  } else {
    const cap = Math.min(nativeCtx, 32_768);
    const kvCapK = Math.max(4, Math.floor(Math.max(0, headroomMb) / Math.max(24, per1k)));
    const rawCtx = kvCapK * 1_024;
    numCtx = snapCtx(rawCtx, cap);
    // When already resident on GPU with healthy free VRAM above the spike reserve, the KV cache for
    // `loadedContextLength` is ALREADY paid for inside `alreadyVramMb` — don't shrink it unnecessarily!
    if (isAlreadyFullyOnGpu && meta.loadedContextLength && meta.loadedContextLength >= 8_192) {
      const freeNow = hw.gpu?.vramFreeMb ?? null;
      const reserveNow = hw.gpu?.vramTotalMb
        ? Math.max(1_024, Math.min(1_536, Math.round(hw.gpu.vramTotalMb * 0.06)))
        : 1_536;
      const loadedSafe = Math.min(meta.loadedContextLength, cap);
      if (freeNow === null || freeNow >= reserveNow) {
        numCtx = Math.max(numCtx, loadedSafe);
      } else if (loadedSafe <= numCtx) {
        numCtx = loadedSafe;
      }
    }
  }

  const isCold = !meta.loadedSizeBytes;
  const preTokenTimeoutMs =
    mode === "cpu" ? (isCold ? 180_000 : 120_000) : isCold ? 90_000 : 45_000;
  const streamIdleMs = mode === "cpu" ? 300_000 : 180_000;
  const keepAlive =
    mode === "gpu" && headroomMb >= 2_048 ? "15m" : mode === "unified" ? "10m" : "5m";
  const toolsReserveTokens = numCtx <= 8_192 ? 1_400 : 2_200;
  const numPredict =
    numCtx <= 8_192 ? 1_536 : Math.min(4_096, Math.max(2_048, Math.floor(numCtx * 0.25)));
  // Reserve realistic output headroom for tool-calling steps (not the full worst-case cap)
  // and use mixed prose/code density so 16K–32K GPUs don't thrash on ordinary Markdown repos.
  const promptReserveOutput = Math.min(numPredict, 1_536);
  const promptCharsPerToken = 2.6;
  const usableChars = Math.max(
    4_000,
    Math.floor((numCtx - toolsReserveTokens - promptReserveOutput) * promptCharsPerToken),
  );
  const compactChars = Math.max(6_000, Math.floor(usableChars * 0.78));

  return {
    mode,
    availableBudgetMb,
    estimatedWeightsMb,
    numCtx,
    keepAlive,
    numPredict,
    temperatureAct: 0.15,
    temperaturePlan: meta.supportsThinking ? 0.6 : 0.2,
    presencePenalty: meta.defaultPresencePenalty ?? 1.0,
    thinkSupported: meta.supportsThinking,
    thinkForAct: false,
    thinkForPlan: meta.supportsThinking,
    preTokenTimeoutMs,
    streamIdleMs,
    compactChars,
    targetChars: Math.floor(compactChars * 0.65),
    historyChars: Math.max(1_500, Math.floor(usableChars * 0.2)),
    keepTail: numCtx <= 8_192 ? 6 : 8,
    toolsReserveTokens,
    charsPerToken: LOCAL_CHARS_PER_TOKEN,
    reason,
  };
}

export async function resolveDynamicLocalBudget(
  base: string,
  model: string,
  deps: { run?: CommandRunner; fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv } = {},
): Promise<{ budget: DynamicLocalBudget; meta: OllamaModelMeta; hw: HardwareReport }> {
  const [{ report, ramFreeMb }, meta] = await Promise.all([
    probeHostHardwareLive(deps.run ?? defaultRunner),
    probeOllamaModelMeta(base, model, deps.fetchImpl ?? fetch),
  ]);
  const budget = computeDynamicLocalBudget(report, ramFreeMb, meta, deps.env ?? process.env);
  return { budget, meta, hw: report };
}

const REASONING_LOGIC_PROMPT_RE =
  /\b(logic puzzle|deduce|clues?|constraints?|exactly \d+|without using|fewer than \d+ words|must not (?:contain|include|use)|output only (?:a )?valid json|only the (?:integer|date|dollar|number|exact)|trace this|without running|business days?|leap year|bitwise|xor|after a \d+%|before the discount|overtake|riddle|contradict)\b/i;

/**
 * Capability-driven thinking policy for local turns: enables native thinking ONLY when the model
 * reports `thinking` support AND the turn is a single-shot chat/logic/constraint task (no file
 * tools or explicit reasoning prompt), keeping multi-step coding/tool loops fast with `think: false`.
 */
export function shouldThinkForLocalTurn(opts: {
  budget: DynamicLocalBudget | null;
  prompt: string;
  chatOnly: boolean;
  allFileToolsOmitted: boolean;
  step: number;
}): boolean {
  if (!opts.budget?.thinkSupported) return false;
  if (opts.step > 0) return false;
  if (opts.chatOnly && opts.allFileToolsOmitted) return true;
  if (opts.chatOnly && REASONING_LOGIC_PROMPT_RE.test(opts.prompt)) return true;
  return false;
}
