export const LLM_BENCHMARK_CATEGORIES = [
  "overall",
  "coding",
  "agentic",
  "reasoning",
  "math",
  "knowledge",
  "design",
] as const;

export type LlmBenchmarkCategory = (typeof LLM_BENCHMARK_CATEGORIES)[number];

export type LlmBenchmarkEntry = {
  model: string;
  provider: string;
  score: number;
  rank: number;
  price_out_per_m: number | null;
  context: number | null;
  open_weights: boolean;
  data_date: string;
  category: LlmBenchmarkCategory;
};

const EXPORT_URL = "https://api.llmbenchmark.ai/v1/export";

const CAT_METRICS: Record<Exclude<LlmBenchmarkCategory, "overall">, Set<string>> = {
  coding: new Set([
    "cursorbench_4_0_score",
    "swebench_resolved",
    "polyglot_pass_rate",
    "livebench_coding",
    "aa_livecodebench",
    "aa_frontiercode_2",
    "aa_scicode",
  ]),
  agentic: new Set([
    "livebench_long_agentic",
    "toolathlon_verified_pass1",
    "bfcl_overall_accuracy",
    "taubench_banking_pass1",
    "aa_terminal_bench_4",
    "aa_terminal_bench_hard",
    "aa_tau2",
  ]),
  reasoning: new Set([
    "livebench_reasoning",
    "aa_hle_diamond",
    "aa_hle",
    "aa_long_context_reasoning",
    "aa_gpqa",
    "aa_critpt_hard",
  ]),
  math: new Set(["matharena_expected_performance", "aa_aime_2025"]),
  knowledge: new Set(["aa_gpqa", "aa_mmlu_pro", "aa_ifbench"]),
  design: new Set(["design_code_overall_elo", "webdev_elo"]),
};

/** Classify a user prompt into the closest LLMBenchmark.ai specialty category. */
export function classifyPromptCategory(text: string): LlmBenchmarkCategory {
  const s = text.toLowerCase();
  if (/\b(css|html|layout|design|ui|ux|svg|palette|theme|responsive|mockup|styling)\b/.test(s))
    return "design";
  if (
    /\b(prove|theorem|integral|equation|matrix|calculus|probability|algebra|math|formula)\b/.test(s)
  )
    return "math";
  if (
    /\b(agent|workflow|multi-step|orchestrat|tool\s*call|autonomous|pipeline|deploy|run\s+and\s+fix)\b/.test(
      s,
    )
  )
    return "agentic";
  if (
    /\b(reason|logic|puzzle|deduce|analyze|tradeoff|compare\s+architectures|why\s+does)\b/.test(s)
  )
    return "reasoning";
  if (/\b(explain|what\s+is|history|define|summarize|facts|knowledge|trivia|research)\b/.test(s))
    return "knowledge";
  if (
    /\b(code|bug|fix|test|refactor|typescript|javascript|python|rust|function|api|compile|build|git|pr|diff)\b/.test(
      s,
    )
  )
    return "coding";
  return "overall";
}

/** Normalize a raw LLMBenchmark.ai row into the common Iris ladder shape. */
export function normalizeBenchmarkRow(
  raw: Record<string, unknown>,
  category: LlmBenchmarkCategory,
  fallbackDate: string,
  index: number,
): LlmBenchmarkEntry {
  const model = String(raw.model ?? raw.name ?? raw.id ?? "unknown");
  const provider = String(raw.provider ?? raw.company ?? raw.vendor ?? "Unknown");
  const score = Number(raw.score ?? raw[category] ?? 0);
  const rank = Number(raw.rank ?? index + 1);
  const priceRaw = raw.price_out_per_m ?? raw.output_price ?? raw.price;
  const price_out_per_m = priceRaw == null ? null : Number(priceRaw);
  const ctxRaw = raw.context ?? raw.context_length;
  const context = ctxRaw == null ? null : Number(ctxRaw);
  const open_weights = Boolean(raw.open_weights ?? raw.openWeights ?? false);
  const data_date = String(raw.data_date ?? fallbackDate);
  return {
    model,
    provider,
    score: Number.isFinite(score) ? score : 0,
    rank: Number.isFinite(rank) ? rank : index + 1,
    price_out_per_m:
      price_out_per_m !== null && Number.isFinite(price_out_per_m) ? price_out_per_m : null,
    context: context !== null && Number.isFinite(context) ? context : null,
    open_weights,
    data_date,
    category,
  };
}

/** Parse LLMBenchmark.ai /v1/export dataset into ranked entries for a category. */
export function entriesFromExport(
  dataset: {
    generatedAt?: string;
    models?: Array<{
      id: string;
      name?: string;
      provider?: string;
      contextLength?: number;
      huggingFaceId?: string | null;
      pricing?: { outputPerM?: number; minOutputPerM?: number };
    }>;
    scores?: Array<{ modelId: string; metric: string; value: number; unit: string }>;
  },
  category: LlmBenchmarkCategory,
): { data_date: string; entries: LlmBenchmarkEntry[] } {
  const data_date = String(dataset.generatedAt ?? new Date().toISOString()).slice(0, 10);
  const modelsById = new Map((dataset.models ?? []).map((m) => [m.id, m]));
  const metrics = category === "overall" ? null : CAT_METRICS[category];
  const buckets = new Map<string, number[]>();

  for (const s of dataset.scores ?? []) {
    if (!modelsById.has(s.modelId)) continue;
    if (metrics && !metrics.has(s.metric)) continue;
    let pct: number | null = null;
    if (s.unit === "ratio" && Number.isFinite(s.value) && s.value > 0 && s.value <= 1.05) {
      pct = Math.min(100, s.value * 100);
    } else if (
      s.unit === "elo" &&
      Number.isFinite(s.value) &&
      (s.metric === "design_code_overall_elo" || s.metric === "webdev_elo")
    ) {
      const lo = s.metric === "webdev_elo" ? 1150 : 850;
      const hi = s.metric === "webdev_elo" ? 1850 : 1500;
      pct = Math.max(5, Math.min(98, ((s.value - lo) / (hi - lo)) * 88 + 8));
    }
    if (pct === null) continue;
    const arr = buckets.get(s.modelId) ?? [];
    arr.push(pct);
    buckets.set(s.modelId, arr);
  }

  const entries: LlmBenchmarkEntry[] = [];
  for (const [id, vals] of buckets.entries()) {
    const m = modelsById.get(id)!;
    const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    const outPrice = m.pricing?.outputPerM ?? m.pricing?.minOutputPerM ?? null;
    entries.push({
      model: String(m.name ?? id),
      provider: String(m.provider ?? id.split("/")[0] ?? "Unknown"),
      score: avg,
      rank: 0,
      price_out_per_m: outPrice != null && Number.isFinite(outPrice) ? outPrice : null,
      context: m.contextLength != null && Number.isFinite(m.contextLength) ? m.contextLength : null,
      open_weights: Boolean(m.huggingFaceId),
      data_date,
      category,
    });
  }
  entries.sort((a, b) => b.score - a.score);
  return { data_date, entries: entries.map((e, i) => ({ ...e, rank: i + 1 })) };
}

/** Fetch a category leaderboard from LLMBenchmark.ai /v1/export (free, no API key, CC BY 4.0). */
export async function fetchLlmBenchmarkCategory(
  category: LlmBenchmarkCategory,
  fetchImpl: typeof fetch = fetch,
): Promise<{ data_date: string; entries: LlmBenchmarkEntry[] }> {
  const res = await fetchImpl(EXPORT_URL);
  if (!res.ok) {
    throw new Error(`LLMBenchmark.ai ${category} failed: ${res.status}`);
  }
  const json = (await res.json()) as {
    dataset?: Parameters<typeof entriesFromExport>[0];
    data_date?: string;
    models?: Record<string, unknown>[];
    rows?: Record<string, unknown>[];
  };
  if (json.dataset) {
    return entriesFromExport(json.dataset, category);
  }
  const data_date = String(json.data_date ?? new Date().toISOString().slice(0, 10));
  const rawRows = Array.isArray(json.models)
    ? json.models
    : Array.isArray(json.rows)
      ? json.rows
      : [];
  const entries = rawRows
    .map((r, i) => normalizeBenchmarkRow(r, category, data_date, i))
    .sort((a, b) => b.score - a.score)
    .map((e, i) => ({ ...e, rank: i + 1 }));
  return { data_date, entries };
}
