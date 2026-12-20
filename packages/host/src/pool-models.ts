import { poolPrivacyLabel, type PoolPrivacy } from "@iris/protocol";
import type { LadderModel } from "./model-ladder.js";
import { aaStaticScoreOf, tierForModel } from "./aa-tier.js";

/** A pool model's display name. Its tier and score come from the AA price (aa-tier.ts), never from a table here. */
type Spec = { label: string };

const FRONTIER_SPECS: Record<string, Spec> = {
  "venice/claude-fable-5-2": {
    label: "Venice · Claude Fable 5.2",
  },
  "venice/claude-opus-5-5": {
    label: "Venice · Claude Opus 5.5",
  },
  "venice/claude-opus-5-5-fast": {
    label: "Venice · Claude Opus 5.5 Fast",
  },
  "venice/claude-sonnet-5-5": {
    label: "Venice · Claude Sonnet 5.5",
  },
  "venice/claude-haiku-5-5": {
    label: "Venice · Claude Haiku 5.5",
  },
  "venice/openai-gpt-63-astra": {
    label: "Venice · GPT-6.3 Astra",
  },
  "venice/openai-gpt-62-astra-pro": {
    label: "Venice · GPT-6.2 Astra Pro",
  },
  "venice/openai-gpt-62-sol-pro": {
    label: "Venice · GPT-6.2 Sol Pro",
  },
  "venice/openai-gpt-53-codex": {
    label: "Venice · GPT-5.3 Codex",
  },
  "venice/grok-4-20": { label: "Venice · Grok 4.20" },
  "venice/grok-4-7": { label: "Venice · Grok 4.7" },
  "venice/gemini-4-neon": {
    label: "Venice · Gemini 4 Neon",
  },
  "venice/gemini-4-carbon": {
    label: "Venice · Gemini 4 Carbon",
  },
  "venice/gemini-3-8-flash": {
    label: "Venice · Gemini 3.8 Flash",
  },
  "venice/deepseek-v4-pro": {
    label: "Venice · DeepSeek V4 Pro",
  },
  "venice/deepseek-v4-1-flash": {
    label: "Venice · DeepSeek V4.1 Flash",
  },
  "venice/qwen-4-max": { label: "Venice · Qwen 4 Max" },
  "venice/qwen3-coder-480b-a35b-instruct-turbo": {
    label: "Venice · Qwen 3 Coder 480B",
  },
  "venice/kimi-k3-1-pro": {
    label: "Venice · Kimi K3.1 Pro",
  },
  "venice/z-ai-glm-5-3": { label: "Venice · GLM 5.3" },
  "venice/nvidia-nemotron-3-ultra-550b-a55b": {
    label: "Venice · Nemotron 3 Ultra",
  },
  "venice/llama-3.3-70b": {
    label: "Venice · Llama 3.3 70B",
  },
};

/** The frontier model ids the pool knows, in the order they are listed. The arena picks its two from these (A-045). */
/**
 * The fast variant of a listed model, such as `venice/claude-opus-5-5-fast` for `venice/claude-opus-5-5` (A-098).
 * Null when the model is not listed, or the list has no fast variant of it, or it is already a fast variant.
 */
export function fastVariantOf(model: string): string | null {
  const fast = `${model}-fast`;
  const has = (id: string) => Object.prototype.hasOwnProperty.call(FRONTIER_SPECS, id);
  return has(model) && has(fast) ? fast : null;
}

export function frontierModelIds(): string[] {
  return Object.keys(FRONTIER_SPECS);
}

export function formatPoolLabel(modelId: string): string {
  const clean = modelId.replace(/^pool:/, "").trim();
  if (FRONTIER_SPECS[clean]) return FRONTIER_SPECS[clean].label;
  if (clean.startsWith("venice/")) return `Venice · ${clean.slice(7)}`;
  if (clean.startsWith("openrouter/")) return `OpenRouter · ${clean.slice(11)}`;
  return `LiteLLM Pool · ${clean}`;
}

/** The display name for a pool model: the table's name when it has one, else the formatted id. */
function inferSpec(id: string): Spec {
  return FRONTIER_SPECS[id] ?? { label: formatPoolLabel(id) };
}

export function buildPoolLadderModels(opts: {
  poolModels?: string[] | undefined;
  defaultModel?: string | null | undefined;
  remainingPct: number;
  /** OpenRouter's retention setting, shown on its models in the picker. */
  openRouterPrivacy?: PoolPrivacy | undefined;
}): LadderModel[] {
  const raw = (opts.poolModels ?? []).filter((m) => m && !m.endsWith("/*"));
  const list = raw.length ? Array.from(new Set(raw)) : opts.defaultModel ? [opts.defaultModel] : [];
  if (opts.defaultModel && !list.includes(opts.defaultModel)) list.unshift(opts.defaultModel);

  return list.map((m) => {
    const spec = inferSpec(m);
    const isOpenRouter = m.replace(/^pool:/, "").startsWith("openrouter/");
    const label = isOpenRouter
      ? `${spec.label} · ${poolPrivacyLabel({ id: "openrouter", privacy: opts.openRouterPrivacy })}`
      : spec.label;
    const id = `pool:${m}`;
    const score = aaStaticScoreOf({ id, label });
    return {
      id,
      leg: "pool" as const,
      level: tierForModel({ id, label }),
      label,
      quota: "pool",
      ...(score === undefined ? {} : { score }),
      remainingPct: opts.remainingPct,
    };
  });
}
