/** Tokens a Claude run read and wrote, as the phone shows them. */
export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number | undefined;
  cacheWriteTokens?: number | undefined;
  reasoningTokens?: number | undefined;
};

/**
 * Reads the usage object Claude Code reports with a run. Cached input counts as input, because the model
 * read it too. Also preserves cacheReadTokens/cacheWriteTokens/reasoningTokens separately for cost telemetry.
 */
export function parseTokenUsage(raw: unknown): TokenUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Record<string, unknown>;
  const count = (key: string): number => {
    const value = u[key];
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  };
  const cacheWriteTokens = count("cache_creation_input_tokens");
  const cacheReadTokens = count("cache_read_input_tokens");
  const reasoningTokens =
    count("reasoning_tokens") ||
    count("thinking_tokens") ||
    (typeof (u.completion_tokens_details as Record<string, unknown> | undefined)
      ?.reasoning_tokens === "number"
      ? Number((u.completion_tokens_details as Record<string, unknown>).reasoning_tokens)
      : 0);
  const inputTokens = count("input_tokens") + cacheWriteTokens + cacheReadTokens;
  const outputTokens = count("output_tokens");
  if (inputTokens === 0 && outputTokens === 0) return null;
  return {
    inputTokens,
    outputTokens,
    ...(cacheReadTokens > 0 ? { cacheReadTokens } : {}),
    ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
    ...(reasoningTokens > 0 ? { reasoningTokens } : {}),
  };
}

/** The usage of several messages added together. Null when the list is empty. */
export function sumTokenUsage(list: TokenUsage[]): TokenUsage | null {
  if (list.length === 0) return null;
  return list.reduce(
    (sum, u) => {
      const cacheReadTokens = (sum.cacheReadTokens ?? 0) + (u.cacheReadTokens ?? 0);
      const cacheWriteTokens = (sum.cacheWriteTokens ?? 0) + (u.cacheWriteTokens ?? 0);
      const reasoningTokens = (sum.reasoningTokens ?? 0) + (u.reasoningTokens ?? 0);
      return {
        inputTokens: sum.inputTokens + u.inputTokens,
        outputTokens: sum.outputTokens + u.outputTokens,
        ...(cacheReadTokens > 0 ? { cacheReadTokens } : {}),
        ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
        ...(reasoningTokens > 0 ? { reasoningTokens } : {}),
      };
    },
    { inputTokens: 0, outputTokens: 0 },
  );
}
