/**
 * Manual source ordering for model routing (S90-01).
 * Unit of order is a source (CLI leg, pool model vendor, remaining pool, or local ollama), never a model id.
 * Price tiers still filter what qualifies; source order decides who is tried first among qualifying models.
 */

export type SourceId =
  | "leg:claude"
  | "leg:cursor"
  | "leg:antigravity"
  | "leg:grok"
  | "leg:codex"
  | "vendor:google"
  | "vendor:openai"
  | "vendor:anthropic"
  | "vendor:deepseek"
  | "vendor:alibaba"
  | "vendor:minimax"
  | "vendor:moonshot"
  | "vendor:xai"
  | "vendor:muse"
  | "pool"
  | "leg:ollama"
  | "leg:llamacpp";

export const KNOWN_SOURCE_IDS: readonly SourceId[] = Object.freeze([
  "leg:claude",
  "leg:cursor",
  "leg:antigravity",
  "leg:grok",
  "leg:codex",
  "vendor:google",
  "vendor:openai",
  "vendor:anthropic",
  "vendor:deepseek",
  "vendor:alibaba",
  "vendor:minimax",
  "vendor:moonshot",
  "vendor:xai",
  "vendor:muse",
  "pool",
  "leg:ollama",
  "leg:llamacpp",
]);

const KNOWN_SET = new Set<string>(KNOWN_SOURCE_IDS);

/** Today's default order: native CLI legs, then pool (including unpinned vendors), then free local ollama. */
export const DEFAULT_SOURCE_ORDER: readonly SourceId[] = Object.freeze([
  "leg:claude",
  "leg:cursor",
  "leg:antigravity",
  "leg:grok",
  "leg:codex",
  "pool",
  "leg:ollama",
]);

export const SOURCE_LABELS: Readonly<Record<SourceId, string>> = Object.freeze({
  "leg:claude": "Claude Code",
  "leg:cursor": "Cursor",
  "leg:antigravity": "Antigravity",
  "leg:grok": "Grok Build",
  "leg:codex": "OpenAI Codex",
  "vendor:google": "Google (pool)",
  "vendor:openai": "OpenAI (pool)",
  "vendor:anthropic": "Anthropic (pool)",
  "vendor:deepseek": "DeepSeek (pool)",
  "vendor:alibaba": "Alibaba / Qwen (pool)",
  "vendor:minimax": "MiniMax (pool)",
  "vendor:moonshot": "Moonshot / Kimi (pool)",
  "vendor:xai": "xAI / Grok (pool)",
  "vendor:muse": "Muse / Llama (pool)",
  pool: "Pool (other vendors)",
  "leg:ollama": "Local (Ollama)",
  "leg:llamacpp": "llama.cpp (local)",
});

const VENDOR_PATTERNS: ReadonlyArray<[SourceId, RegExp]> = [
  ["vendor:google", /(?:^|\/|\b)(?:google|gemini|gemma)(?:$|[-_./:\s0-9])/i],
  ["vendor:openai", /(?:^|\/|\b)(?:openai|gpt|o[134])(?:$|[-_./:\s0-9])/i],
  ["vendor:anthropic", /(?:^|\/|\b)(?:anthropic|claude)(?:$|[-_./:\s0-9])/i],
  ["vendor:deepseek", /(?:^|\/|\b)deepseek(?:$|[-_./:\s0-9])/i],
  ["vendor:alibaba", /(?:^|\/|\b)(?:alibaba|qwen|qwq)(?:$|[-_./:\s0-9])/i],
  ["vendor:minimax", /(?:^|\/|\b)minimax(?:$|[-_./:\s0-9])/i],
  ["vendor:moonshot", /(?:^|\/|\b)(?:moonshot|kimi)(?:$|[-_./:\s0-9])/i],
  ["vendor:xai", /(?:^|\/|\b)(?:xai|x-ai|grok)(?:$|[-_./:\s0-9])/i],
  ["vendor:muse", /(?:^|\/|\b)(?:muse|meta|llama)(?:$|[-_./:\s0-9])/i],
];

export type SourceLikeModel = {
  id: string;
  leg: string;
  label?: string | undefined;
  vendor?: string | undefined;
};

export function isKnownSourceId(value: unknown): value is SourceId {
  return typeof value === "string" && KNOWN_SET.has(value);
}

/** Keeps known, deduplicated source ids in order; drops unknown entries. Empty returns default order. */
export function parseSourceOrder(raw: unknown): SourceId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SOURCE_ORDER];
  const seen = new Set<SourceId>();
  const out: SourceId[] = [];
  for (const item of raw) {
    if (isKnownSourceId(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out.length ? out : [...DEFAULT_SOURCE_ORDER];
}

/**
 * Resolves a model's routing source:
 * its leg when not `pool`, otherwise its recognised pool vendor, otherwise `pool`.
 */
export function sourceOf(model: SourceLikeModel): SourceId {
  if (model.leg && model.leg !== "pool") {
    if (model.leg === "muse") return "vendor:muse";
    const legSource = `leg:${model.leg}`;
    if (isKnownSourceId(legSource)) return legSource;
    return "pool";
  }
  const haystack = [model.vendor, model.id, model.label].filter(Boolean).join(" ");
  for (const [source, re] of VENDOR_PATTERNS) {
    if (re.test(haystack)) return source;
  }
  return "pool";
}

/**
 * Groups candidates by source in the given order, keeping each group's existing order.
 * Sources omitted from `order` are appended in DEFAULT_SOURCE_ORDER (unmentioned pool vendors stay
 * grouped under `pool`'s slot so the default order matches today's behaviour without dropping models).
 */
export function orderSources<T extends SourceLikeModel>(
  order: readonly string[] | undefined,
  candidates: readonly T[],
): T[] {
  const effective = order && order.length ? parseSourceOrder(order) : [...DEFAULT_SOURCE_ORDER];
  const explicitSet = new Set<SourceId>(effective);
  const fullOrder: SourceId[] = [...effective];
  for (const id of DEFAULT_SOURCE_ORDER) {
    if (!explicitSet.has(id)) {
      explicitSet.add(id);
      fullOrder.push(id);
    }
  }
  const buckets = new Map<SourceId, T[]>();
  for (const src of fullOrder) buckets.set(src, []);
  for (const candidate of candidates) {
    const src = sourceOf(candidate);
    const key: SourceId = explicitSet.has(src) ? src : "pool";
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
      fullOrder.push(key);
    }
    list.push(candidate);
  }
  return fullOrder.flatMap((src) => buckets.get(src) ?? []);
}

/**
 * Returns the owner's manual source order when `legOrderAuto` is explicitly false,
 * or when `legOrderAuto` is unset and a non-default `legOrder` is saved.
 */
export function manualSourceOrderFrom(prefs: {
  legOrder?: readonly string[] | undefined;
  legOrderAuto?: boolean | undefined;
}): SourceId[] | undefined {
  const hasCustomSavedOrder = Boolean(
    prefs.legOrder?.length &&
    parseSourceOrder(prefs.legOrder).join() !== DEFAULT_SOURCE_ORDER.join(),
  );
  const useManualOrder =
    prefs.legOrderAuto === false || (prefs.legOrderAuto === undefined && hasCustomSavedOrder);
  return useManualOrder ? parseSourceOrder(prefs.legOrder) : undefined;
}

export function sourceLabel(id: SourceId | string): string {
  return isKnownSourceId(id) ? SOURCE_LABELS[id] : String(id);
}
