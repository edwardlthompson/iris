/**
 * Multi-format LLM API payload normalizer & reasoning-effort bridge (INSP-09).
 * Inspired by `QuantumNous/new-api` (OpenAI Chat / Anthropic Messages / Gemini).
 */

export type CanonicalMessage = { role: "system" | "user" | "assistant"; content: string };
export type EffortLevel = "low" | "medium" | "high" | "max";

export function normalizeReasoningEffort(raw: unknown): EffortLevel | undefined {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (v === "low" || v === "minimal" || v === "fast") return "low";
  if (v === "medium" || v === "med" || v === "balanced") return "medium";
  if (v === "high" || v === "deep") return "high";
  if (v === "max" || v === "xhigh" || v === "ultra") return "max";
  return undefined;
}

export function toAnthropicPayload(
  model: string,
  messages: readonly CanonicalMessage[],
  opts?: { maxTokens?: number; effort?: EffortLevel },
): Record<string, unknown> {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const rest = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role, content: m.content }));
  const budgetMap: Record<EffortLevel, number> = {
    low: 1024,
    medium: 4096,
    high: 8192,
    max: 16384,
  };
  return {
    model,
    max_tokens: opts?.maxTokens ?? 4096,
    ...(system ? { system } : {}),
    messages: rest,
    ...(opts?.effort
      ? { thinking: { type: "enabled", budget_tokens: budgetMap[opts.effort] } }
      : {}),
  };
}

export function toGeminiPayload(
  messages: readonly CanonicalMessage[],
  opts?: { effort?: EffortLevel },
): Record<string, unknown> {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));
  const budgetMap: Record<EffortLevel, number> = { low: 512, medium: 2048, high: 8192, max: 16384 };
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    ...(opts?.effort
      ? { generationConfig: { thinkingConfig: { thinkingBudget: budgetMap[opts.effort] } } }
      : {}),
  };
}
