import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { shouldSoftThrottle } from "./budget-guard.js";
import { getCurrentPoolSpendUsd, probePoolStatus } from "./pool-runtime.js";

export type BotArchetype = "chat" | "research" | "reasoning" | "fast";

export type RankedBotModel = {
  modelId: string;
  name: string;
  archetype: BotArchetype;
  score: number;
  costOutPerM: number | null;
  signals: string[];
};

const ARCHETYPE_METRICS: Record<Exclude<BotArchetype, "fast">, ReadonlySet<string>> = {
  chat: new Set([
    "scale-seal:scale_multichallenge",
    "aa-api:aa_ifbench",
    "epoch:epoch_simplebench",
    "aa-api:aa_mmlu_pro",
    "aa-api:aa_gpqa",
    "epoch:epoch_gpqa_diamond",
    "cat:knowledge",
    "cat:overall",
  ]),
  research: new Set([
    "browsecomp-plus:browsecomp_plus_accuracy",
    "kaggle:kaggle_facts_grounding",
    "kaggle:kaggle_facts_average",
    "kagi:kagi_accuracy",
    "aa-api:aa_tau2",
    "bfcl:bfcl_overall_accuracy",
    "aa-api:aa_gpqa",
    "cat:knowledge",
    "cat:agentic",
  ]),
  reasoning: new Set([
    "aa-api:aa_hle_diamond",
    "aa-api:aa_hle",
    "livebench:livebench_reasoning",
    "aa-api:aa_long_context_reasoning",
    "scale-seal:scale_prbench_finance",
    "scale-seal:scale_prbench_legal",
    "cat:reasoning",
  ]),
};

type SnapshotRow = {
  name?: string;
  score?: number;
  cost?: number | null;
  provenance?: Array<{ label?: string; score?: number }>;
};

let cachedSnapshot: {
  at: number;
  byKey: Map<string, { name: string; cost: number | null; metrics: Map<string, number> }>;
} | null = null;

function findSnapshotPath(): string | null {
  const candidates = [
    resolve(process.cwd(), "apps", "phone", "www", "ladder-snapshot.json"),
    resolve(process.cwd(), "..", "..", "apps", "phone", "www", "ladder-snapshot.json"),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

function loadBenchmarkMetrics(): Map<
  string,
  { name: string; cost: number | null; metrics: Map<string, number> }
> {
  if (cachedSnapshot && Date.now() - cachedSnapshot.at < 5 * 60_000) return cachedSnapshot.byKey;
  const byKey = new Map<
    string,
    { name: string; cost: number | null; metrics: Map<string, number> }
  >();
  const path = findSnapshotPath();
  if (!path) return byKey;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as {
      byCategory?: Record<string, SnapshotRow[]>;
    };
    for (const [catName, rows] of Object.entries(raw.byCategory || {})) {
      for (const r of rows || []) {
        const key = canonicalModelKey(r.name || "");
        if (!key) continue;
        const entry = byKey.get(key) ?? {
          name: r.name || key,
          cost: typeof r.cost === "number" ? r.cost : null,
          metrics: new Map<string, number>(),
        };
        if (entry.cost === null && typeof r.cost === "number") entry.cost = r.cost;
        if (typeof r.score === "number" && Number.isFinite(r.score)) {
          entry.metrics.set(
            `cat:${catName}`,
            Math.max(entry.metrics.get(`cat:${catName}`) ?? 0, r.score),
          );
        }
        for (const p of r.provenance || []) {
          if (p.label && typeof p.score === "number" && Number.isFinite(p.score)) {
            entry.metrics.set(p.label, Math.max(entry.metrics.get(p.label) ?? 0, p.score));
          }
        }
        byKey.set(key, entry);
      }
    }
    cachedSnapshot = { at: Date.now(), byKey };
  } catch {
    /* ignore corrupt snapshot */
  }
  return byKey;
}

/** Infer the best chatbot archetype from a bot's persona + task prompt. */
export function inferBotArchetype(text: string): BotArchetype {
  const t = String(text || "");
  if (
    /\b(news|brief|headline|search|trend|weather|price|stock|crypto|digest|daily|today|latest)\b/i.test(
      t,
    )
  ) {
    return "research";
  }
  if (
    /\b(analyz|strategy|finance|legal|prove|deep|compare|tradeoff|audit|thesis|report)\b/i.test(t)
  ) {
    return "reasoning";
  }
  if (/\b(quick|fast|short|one-liner|ping|tldr|remind)\b/i.test(t)) {
    return "fast";
  }
  return "chat";
}

/** Rank all available Venice pool models for a given chatbot archetype using live benchmark scores. */
export function rankVeniceBotModels(
  archetype: BotArchetype,
  availableModels: string[],
): RankedBotModel[] {
  const bench = loadBenchmarkMetrics();
  const metricSet = archetype === "fast" ? ARCHETYPE_METRICS.chat : ARCHETYPE_METRICS[archetype];
  const out: RankedBotModel[] = [];
  for (const rawId of availableModels) {
    if (!rawId || rawId.endsWith("/*")) continue;
    const key = canonicalModelKey(rawId);
    const entry = bench.get(key);
    if (!entry) continue;
    const vals: number[] = [];
    const signals: string[] = [];
    for (const m of metricSet) {
      const s = entry.metrics.get(m);
      if (typeof s === "number") {
        vals.push(s);
        signals.push(`${m.split(":")[1]}=${s}`);
      }
    }
    if (!vals.length) continue;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    // Slight bonus for multi-benchmark coverage so 1-metric outliers don't dominate.
    const coverageBoost = Math.min(4, vals.length * 0.8);
    let score = Math.round((avg + coverageBoost) * 10) / 10;
    if (archetype === "fast") {
      if (entry.cost != null && entry.cost > 4) continue;
      const costFactor = entry.cost != null ? Math.log2(2 + entry.cost) : 2.5;
      score = Math.round((score / costFactor) * 10) / 10;
    }
    out.push({
      modelId: rawId.startsWith("pool:") ? rawId : `pool:${rawId}`,
      name: entry.name,
      archetype,
      score,
      costOutPerM: entry.cost,
      signals: signals.slice(0, 4),
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Select the best available Venice model dynamically for a bot/schedule based on live benchmarks. */
export async function selectBestBotModel(opts: {
  prompt: string;
  archetype?: BotArchetype | undefined;
  pinnedModel?: string | undefined;
  availableModels?: string[] | undefined;
}): Promise<{ modelId: string; archetype: BotArchetype; reason: string }> {
  if (opts.pinnedModel?.trim()) {
    const id = opts.pinnedModel.trim();
    return {
      modelId: id.startsWith("pool:") ? id : `pool:${id}`,
      archetype: opts.archetype ?? inferBotArchetype(opts.prompt),
      reason: "Pinned bot model",
    };
  }
  const throttled = shouldSoftThrottle(getCurrentPoolSpendUsd());
  const archetype = throttled ? "fast" : (opts.archetype ?? inferBotArchetype(opts.prompt));
  const avail = opts.availableModels ?? (await probePoolStatus()).models;
  const ranked = rankVeniceBotModels(archetype, avail);
  const top = ranked[0];
  if (top) {
    return {
      modelId: top.modelId,
      archetype,
      reason: `Top ${archetype} benchmark${throttled ? " (budget saver)" : ""} (${top.name}, score ${top.score}${top.costOutPerM != null ? `, $${top.costOutPerM}/M` : ""})`,
    };
  }
  return {
    modelId: "pool:venice/openai-gpt-4o-mini-2024-07-18",
    archetype,
    reason: "Fallback default (no benchmark match)",
  };
}
