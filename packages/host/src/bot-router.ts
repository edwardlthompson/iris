import { readFileSync } from "node:fs";
import { benchmarkSnapshotPath } from "./benchmark-snapshot.js";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { shouldSoftThrottle } from "./budget-guard.js";
import { getCurrentPoolSpendUsd, probePoolStatus } from "./pool-runtime.js";
import { DEFAULT_REPLY_TIER, TIERS, parseTier, type Tier } from "./tier-shift.js";
import { LEDGER_TOOLS } from "./bot-tool-defs.js";
import { LedgerRowSchema, newLedgerId, type LedgerRow } from "./ledger.js";

export type BotArchetype = "chat" | "research" | "reasoning" | "fast" | "orchestrator";

export type RankedBotModel = {
  modelId: string;
  name: string;
  archetype: BotArchetype;
  score: number;
  costOutPerM: number | null;
  signals: string[];
  /** The benchmark band of this model (Savings to Expensive), or null when the snapshot names none. */
  band: Tier | null;
};

const ARCHETYPE_METRICS: Record<
  Exclude<BotArchetype, "fast" | "orchestrator">,
  ReadonlySet<string>
> = {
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
  band?: string;
  provenance?: Array<{ label?: string; score?: number }>;
};

type BenchEntry = {
  name: string;
  cost: number | null;
  band: Tier | null;
  metrics: Map<string, number>;
};

let cachedSnapshot: {
  at: number;
  path: string;
  byKey: Map<string, BenchEntry>;
} | null = null;

export { benchmarkSnapshotPath };

export const ORCHESTRATOR_MAX_WORKERS = 5;

/** Five schema-driven questions asked on first use of an orchestrator PM bot (S87-08). */
export const ORCHESTRATOR_INTERVIEW_QUESTIONS = [
  { id: "assigneeBotId", column: 1, prompt: "Which worker bot owns this task (id or name)?" },
  { id: "brief", column: 2, prompt: "What is the concise job brief (max 400 characters)?" },
  {
    id: "allowedToolKinds",
    column: 3,
    prompt:
      "Which tool kinds may it use (comma-separated: read, search, write, shell, browser, peer, ledger)?",
  },
  { id: "approval", column: 4, prompt: "What approval level applies (ultra, ask, auto, turbo)?" },
  {
    id: "triggerAndDone",
    column: 5,
    prompt: "When should it run (5-field cron) and what marks it done (cron | done-when)?",
  },
] as const;

/** Tools granted to an archetype: only `orchestrator` carries the six PM ledger tools. */
export function archetypeTools(archetype: BotArchetype): typeof LEDGER_TOOLS {
  return archetype === "orchestrator" ? LEDGER_TOOLS : [];
}

/** Map answers from the 5-question interview onto columns 1–6, producing a `proposed` LedgerRow only. */
export function buildProposedLedgerRowFromInterview(answers: {
  assigneeBotId: string;
  brief: string;
  allowedToolKinds: string | string[];
  approval: string;
  trigger: string;
  doneWhen: string;
  tz?: string;
}): LedgerRow {
  const kinds = Array.isArray(answers.allowedToolKinds)
    ? answers.allowedToolKinds
    : String(answers.allowedToolKinds || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  return LedgerRowSchema.parse({
    id: newLedgerId(),
    assigneeBotId: String(answers.assigneeBotId || "").trim(),
    brief: String(answers.brief || "").trim(),
    allowedToolKinds: kinds,
    approval: String(answers.approval || "ask")
      .trim()
      .toLowerCase(),
    trigger: String(answers.trigger || "").trim(),
    tz: String(answers.tz || "UTC").trim() || "UTC",
    doneWhen: String(answers.doneWhen || "").trim(),
    status: "proposed",
    ownerApproved: false,
    routineId: null,
    lastRunId: null,
    createdAt: Date.now(),
  });
}

/** The benchmark band a model sits in, or null when the snapshot does not place it. */
export function benchmarkBandOf(modelId: string): Tier | null {
  return loadBenchmarkMetrics().get(canonicalModelKey(modelId))?.band ?? null;
}

function loadBenchmarkMetrics(): Map<string, BenchEntry> {
  const path = benchmarkSnapshotPath();
  if (
    cachedSnapshot &&
    cachedSnapshot.path === path &&
    Date.now() - cachedSnapshot.at < 5 * 60_000
  ) {
    return cachedSnapshot.byKey;
  }
  const byKey = new Map<string, BenchEntry>();
  if (!path) return byKey;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as {
      byCategory?: Record<string, SnapshotRow[]>;
    };
    for (const [catName, rows] of Object.entries(raw.byCategory || {})) {
      for (const r of rows || []) {
        const key = canonicalModelKey(r.name || "");
        if (!key) continue;
        const entry: BenchEntry = byKey.get(key) ?? {
          name: r.name || key,
          cost: typeof r.cost === "number" ? r.cost : null,
          band: null,
          metrics: new Map<string, number>(),
        };
        if (entry.cost === null && typeof r.cost === "number") entry.cost = r.cost;
        if (entry.band === null) entry.band = parseTier(String(r.band ?? "").toLowerCase());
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
    cachedSnapshot = { at: Date.now(), path, byKey };
  } catch {
    /* ignore corrupt snapshot */
  }
  return byKey;
}

/** Infer the best chatbot archetype from a bot's persona + task prompt. */
export function inferBotArchetype(text: string): BotArchetype {
  const t = String(text || "");
  if (/\b(orchestrat|project manager|\bpm\b|delegate|team ledger|coordinate bots)\b/i.test(t)) {
    return "orchestrator";
  }
  if (/\b(news|brief|headline|search|trend|weather|price|stock|crypto|digest|latest)\b/i.test(t)) {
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
  const metricSet =
    archetype === "fast" || archetype === "orchestrator"
      ? ARCHETYPE_METRICS[archetype === "orchestrator" ? "reasoning" : "chat"]
      : ARCHETYPE_METRICS[archetype];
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
      band: entry.band,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * The ranked models in the reply tier's band, best first. A band with no model is skipped for the next band down,
 * then the next band up, as snapTier does. Bands in `disabled` are never chosen (same as Chat routing).
 * A list with no band data at all comes back whole, with band null.
 */
export function tierCandidates(
  ranked: RankedBotModel[],
  tier: Tier,
  disabled: readonly Tier[] = [],
): { list: RankedBotModel[]; band: Tier | null; shifted: boolean } {
  if (!ranked.some((m) => m.band)) {
    return { list: ranked, band: null, shifted: false };
  }
  const off = new Set(disabled);
  const start = TIERS.indexOf(tier);
  const order: number[] = [];
  for (let i = start; i >= 0; i -= 1) order.push(i);
  for (let i = start + 1; i < TIERS.length; i += 1) order.push(i);
  for (const i of order) {
    const band = TIERS[i]!;
    if (off.has(band)) continue;
    let bestLowerScore = -1;
    for (let j = 0; j < i; j++) {
      const lowerBand = TIERS[j]!;
      if (off.has(lowerBand)) continue;
      for (const m of ranked) {
        if (m.band === lowerBand && m.score > bestLowerScore) bestLowerScore = m.score;
      }
    }
    const list = ranked.filter(
      (m) => m.band === band && (bestLowerScore < 0 || m.score >= bestLowerScore),
    );
    if (list.length) return { list, band, shifted: i !== start };
  }
  return { list: [], band: null, shifted: false };
}

/** A model with this many HTTP 400 or 5xx failures from one bot within an hour is skipped for that bot for the next hour. */
const FAILURE_LIMIT = 3;
const HOUR_MS = 60 * 60 * 1000;
/** The first-token times kept for each model. Their median ranks the model. */
const FIRST_TOKEN_SAMPLES = 5;
/** Ranks a model with no measured first token as if it took this long, so a new model is neither favoured nor held back. */
const UNMEASURED_FIRST_TOKEN_MS = 2_000;

type FailureRecord = { at: number[]; skipUntil: number };
/** Failures by bot and model, kept in memory. A restart clears them, and the next call tests the model again. */
const failuresByPair = new Map<string, FailureRecord>();
/** Recent first-token times by model. */
const firstTokenByModel = new Map<string, number[]>();

function bareModel(model: string): string {
  return model.replace(/^pool:/, "");
}

function pairKey(botId: string, model: string): string {
  return `${botId}\u0000${bareModel(model)}`;
}

/** Records one failed call to a model from a bot. Only an HTTP 400 or a 5xx counts. Other failures say nothing about the model. */
export function noteModelFailure(
  botId: string,
  model: string,
  httpStatus: number | undefined,
  now = Date.now(),
): void {
  const counts =
    httpStatus === 400 || (httpStatus !== undefined && httpStatus >= 500 && httpStatus < 600);
  if (!counts) return;
  const key = pairKey(botId, model);
  const record = failuresByPair.get(key) ?? { at: [], skipUntil: 0 };
  record.at = record.at.filter((t) => now - t < HOUR_MS);
  record.at.push(now);
  if (record.at.length >= FAILURE_LIMIT) {
    record.skipUntil = now + HOUR_MS;
    record.at = [];
  }
  failuresByPair.set(key, record);
}

/** True while a model is skipped for a bot. */
export function isModelSkipped(botId: string, model: string, now = Date.now()): boolean {
  return now < (failuresByPair.get(pairKey(botId, model))?.skipUntil ?? 0);
}

/** Records how long a model took to send its first token in an answer. The last few answers are kept. */
export function noteFirstToken(model: string, ms: number): void {
  const key = bareModel(model);
  firstTokenByModel.set(
    key,
    [...(firstTokenByModel.get(key) ?? []), ms].slice(-FIRST_TOKEN_SAMPLES),
  );
}

/** The median time a model took to send its first token, or undefined before it has answered. */
export function measuredFirstToken(model: string): number | undefined {
  const samples = firstTokenByModel.get(bareModel(model));
  if (!samples?.length) return undefined;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Words that ask for depth in plain words. Only a prompt with one of them keeps the quality-first order. */
const DEPTH_WORDS = /\b(in[ -]depth|thorough(?:ly)?|deep[ -]dive|comprehensive(?:ly)?|detailed)\b/i;

/** True when the prompt asks for depth in plain words, such as "in depth" or "thorough". */
export function asksForDepth(text: string): boolean {
  return DEPTH_WORDS.test(String(text || ""));
}

/**
 * The models of one reply tier, in the order to try them. A prompt that asks for depth keeps the benchmark order.
 * Any other prompt weighs the benchmark score against the measured first token, so a fast model is not held back by
 * a slow one that scores a little higher. A model the bot has failed on three times in the hour is left out.
 */
export function orderReplyModels(
  list: RankedBotModel[],
  opts: { deep: boolean; botId?: string | undefined; now?: number | undefined },
): RankedBotModel[] {
  const usable = list.filter(
    (m) => !opts.botId || !isModelSkipped(opts.botId, m.modelId, opts.now),
  );
  if (opts.deep) return [...usable].sort((a, b) => b.score - a.score);
  const weight = (m: RankedBotModel) =>
    m.score / Math.log2(2 + (measuredFirstToken(m.modelId) ?? UNMEASURED_FIRST_TOKEN_MS) / 1000);
  return [...usable].sort((a, b) => weight(b) - weight(a));
}

/** Select the best available Venice model dynamically for a bot/schedule based on live benchmarks. */
export async function selectBestBotModel(opts: {
  prompt: string;
  archetype?: BotArchetype | undefined;
  pinnedModel?: string | undefined;
  availableModels?: string[] | undefined;
  /** The reply tier: the answer comes from that benchmark band. Defaults to Balanced. */
  tier?: Tier | undefined;
  /** Chat routing tiers the owner switched off — never picked for bots either. */
  disabledTiers?: readonly Tier[] | undefined;
  /** The bot the pick is for. A model it has failed on three times in the hour is passed over. */
  botId?: string | undefined;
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
  const tier = opts.tier ?? DEFAULT_REPLY_TIER;
  const disabled = opts.disabledTiers ?? [];
  const banded = tierCandidates(rankVeniceBotModels(archetype, avail), tier, disabled);
  const list = orderReplyModels(banded.list, {
    deep: asksForDepth(opts.prompt),
    botId: opts.botId,
  });
  const top = list[0];
  if (top) {
    const moved = banded.shifted
      ? `No ${tier} model is in this pool, so the ${banded.band} band was used. `
      : "";
    return {
      modelId: top.modelId,
      archetype,
      reason: `${moved}Top ${archetype} benchmark${throttled ? " (budget saver)" : ""} (${top.name}, score ${top.score}${top.costOutPerM != null ? `, $${top.costOutPerM}/M` : ""})`,
    };
  }
  if (!benchmarkSnapshotPath()) {
    return {
      modelId: "pool:venice/openai-gpt-4o-mini-2024-07-18",
      archetype,
      reason:
        "No benchmark data: no ladder-snapshot.json was found (set IRIS_LADDER_SNAPSHOT, or keep the file beside the host), so this reply used a fixed model.",
    };
  }
  return {
    modelId: "pool:venice/openai-gpt-4o-mini-2024-07-18",
    archetype,
    reason: "Fallback default (no benchmark match)",
  };
}
