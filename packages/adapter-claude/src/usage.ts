/** Tokens a Claude run read and wrote, as the phone shows them. */
export type TokenUsage = { inputTokens: number; outputTokens: number };

/**
 * Reads the usage object Claude Code reports with a run. Cached input counts as input, because the model
 * read it too. Returns null when nothing was reported.
 */
export function parseTokenUsage(raw: unknown): TokenUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Record<string, unknown>;
  const count = (key: string): number => {
    const value = u[key];
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  };
  const inputTokens =
    count("input_tokens") + count("cache_creation_input_tokens") + count("cache_read_input_tokens");
  const outputTokens = count("output_tokens");
  return inputTokens === 0 && outputTokens === 0 ? null : { inputTokens, outputTokens };
}

/** The usage of several messages added together. Null when the list is empty. */
export function sumTokenUsage(list: TokenUsage[]): TokenUsage | null {
  if (list.length === 0) return null;
  return list.reduce(
    (sum, u) => ({
      inputTokens: sum.inputTokens + u.inputTokens,
      outputTokens: sum.outputTokens + u.outputTokens,
    }),
    { inputTokens: 0, outputTokens: 0 },
  );
}
