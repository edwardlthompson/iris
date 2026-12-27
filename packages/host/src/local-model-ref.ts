/**
 * Canonical model-reference resolver for local (Ollama / LM Studio) and pooled models (#159).
 * Eliminates the `ollama:` vs `ollama/` vs `pool:ollama/` prefix mismatch across routing,
 * streaming, local-profile guards, adversary selection, and subagents.
 */

export type LocalProviderKind = "ollama" | "lmstudio" | "llamacpp" | "litellm";

export type ParsedModelRef = {
  provider: LocalProviderKind;
  /** Raw model identifier expected by the target backend (e.g. `qwen3.5:27b`). */
  rawModel: string;
  /** Canonical Iris identifier (`ollama:<tag>`, `lmstudio:<id>`, or original cloud/pool id). */
  canonical: string;
  isLocal: boolean;
  /** True only for providers that understand Anthropic `cache_control` content blocks. */
  supportsCacheControl: boolean;
};

const EMBED_NAME_RE =
  /(?:^|[-_/:.])(?:embed|embedding|embeddings|bge|e5|nomic-embed|mxbai-embed|arctic-embed|rerank|reranker)(?:$|[-_/:.0-9])/i;

/**
 * Parses any model identifier form (`ollama:tag`, `ollama/tag`, `pool:ollama/tag`,
 * `pool:ollama:tag`, `lmstudio:id`, `lmstudio/id`, `local:id`, `local/id`, or cloud/pool ids).
 */
export function parseModelRef(modelId: string | undefined | null): ParsedModelRef {
  const original = String(modelId ?? "").trim();
  if (!original) {
    return {
      provider: "litellm",
      rawModel: "",
      canonical: "",
      isLocal: false,
      supportsCacheControl: true,
    };
  }

  let s = original;
  // Unwrap `pool:` only when it wraps a local provider prefix (e.g. `pool:ollama/qwen3.5:27b`).
  if (/^pool:(?:ollama|lmstudio|llamacpp|local)[:/]/i.test(s)) {
    s = s.slice(5);
  }
  if (/^local[:/]/i.test(s)) {
    const rest = s.slice(6).trim();
    if (/^(?:ollama|lmstudio|llamacpp)[:/]/i.test(rest)) {
      s = rest;
    } else {
      return {
        provider: "ollama",
        rawModel: rest,
        canonical: `ollama:${rest}`,
        isLocal: true,
        supportsCacheControl: false,
      };
    }
  }
  if (/^llamacpp[:/]/i.test(s)) {
    const rest = s.slice(9).trim();
    return {
      provider: "llamacpp",
      rawModel: rest,
      canonical: `llamacpp:${rest}`,
      isLocal: true,
      supportsCacheControl: false,
    };
  }
  if (/^ollama[:/]/i.test(s)) {
    const rest = s.slice(7).trim();
    return {
      provider: "ollama",
      rawModel: rest,
      canonical: `ollama:${rest}`,
      isLocal: true,
      supportsCacheControl: false,
    };
  }
  if (/^lmstudio[:/]/i.test(s)) {
    const rest = s.slice(9).trim();
    return {
      provider: "lmstudio",
      rawModel: rest,
      canonical: `lmstudio:${rest}`,
      isLocal: true,
      supportsCacheControl: false,
    };
  }
  const stripped = original.replace(/^pool:/i, "").trim();
  return {
    provider: "litellm",
    rawModel: stripped,
    canonical: original,
    isLocal: false,
    supportsCacheControl: true,
  };
}

export function isLocalModelId(modelId: string | undefined | null): boolean {
  return parseModelRef(modelId).isLocal;
}

export function isOllamaModelId(modelId: string | undefined | null): boolean {
  return parseModelRef(modelId).provider === "ollama";
}

export function isLmStudioModelId(modelId: string | undefined | null): boolean {
  return parseModelRef(modelId).provider === "lmstudio";
}

export function isLlamacppModelId(modelId: string | undefined | null): boolean {
  return parseModelRef(modelId).provider === "llamacpp";
}

export function canonicalLocalModelId(modelId: string | undefined | null): string {
  return parseModelRef(modelId).canonical;
}

/** Normalized llama.cpp server base URL honoring `IRIS_LLAMACPP_URL` / `LLAMACPP_URL`. */
export function llamacppBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env.IRIS_LLAMACPP_URL || env.LLAMACPP_URL || "").trim();
  if (!raw) return "http://127.0.0.1:8080";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  return withScheme.replace("://0.0.0.0", "://127.0.0.1").replace(/\/+$/, "");
}

/** Normalized Ollama base URL honoring `OLLAMA_HOST` (including scheme-less `host:port`). */
export function ollamaBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env.OLLAMA_HOST || "").trim();
  if (!raw) return "http://127.0.0.1:11434";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  // Binding address `0.0.0.0` is unreachable as a client target on Windows; map to loopback.
  return withScheme.replace("://0.0.0.0", "://127.0.0.1").replace(/\/+$/, "");
}

/** Normalized LM Studio base URL honoring `LMSTUDIO_HOST` / `IRIS_LMSTUDIO_URL`. */
export function lmStudioBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env.IRIS_LMSTUDIO_URL || env.LMSTUDIO_HOST || "").trim();
  if (!raw) return "http://127.0.0.1:1234";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  return withScheme.replace("://0.0.0.0", "://127.0.0.1").replace(/\/+$/, "");
}

/** True for embedding/reranker models that must never be picked as chat/coding generators. */
export function isEmbeddingOnlyModelName(name: string): boolean {
  return EMBED_NAME_RE.test(String(name || "").trim());
}
