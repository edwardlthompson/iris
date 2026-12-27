// The benchmark ladder's build step: pure (no DOM, no network), so the daily job and the tests share it.
// scripts/refresh-benchmarks.mjs runs buildSnapshot() over the LLMBenchmark.ai export once a day and writes
// ladder-snapshot.json: every category's cards AND its chart geometry (positions, scales, curves, colours, legend).
// The phone only reads that file. ladder-view.js calls the same functions for one category, and only when the
// snapshot does not cover it.
import { cardColour, legendFor, vendorColour } from "./ladder-access.js";
import { ladderCards } from "./ladder-model.js";
import { LOCAL_BUILDS } from "./local-builds.js";
import { localBuildVerdict } from "./local-builds-model.js";

export const EXPORT_URL = "https://api.llmbenchmark.ai/v1/export";
/** How long the phone waits on the live export before it gives up (only used when the snapshot lacks a category). */
export const EXPORT_TIMEOUT_MS = 8000;
export const SNAPSHOT_VERSION = 4;
/** The effort shown for a benchmark row whose source gives no effort setting. */
export const INFERRED_EFFORT = "default, inferred";
/** The most cards any one category keeps, for readability. */
export const CARDS_PER_CATEGORY = 75;

/**
 * Open-weight models AA has scored whose Hugging Face link the export does not carry. The repository is listed on the
 * model maker's Hugging Face account (checked 2026-12-25), so its weights can be downloaded.
 */
export const LOCAL_HF_OVERRIDES = {
  "inclusionAI: Ling 3.0 Flash Fin": "inclusionAI/Ling-3.0-flash-FIN",
};

/** A model's Hugging Face id: the export's own link, else a reviewed override. Null for a closed or unlinked model. */
export function localHuggingFaceId(m) {
  return m?.huggingFaceId || LOCAL_HF_OVERRIDES[m?.name] || null;
}

/**
 * Parameter counts (billions) the export does not publish, from each repository's own weight files (checked
 * 2026-12-25). Ling 3.0 Flash Fin: its safetensors total. Qwen4 35B A3B: its safetensors total, 56.82B (the larger
 * figure). Mistral Large 4: its repository name says 1T, and its weight files total 1.06 TB.
 */
export const LOCAL_PARAMS_OVERRIDES = {
  // Hugging Face safetensors totals, read 2026-12-26: the snapshot had no count for these two.
  "DeepSeek: DeepSeek V4.1 Flash 1214": 763.21,
  "Meta: Muse Glimmer 1.5": 29.78,
  "inclusionAI: Ling 3.0 Flash Fin": 127.49,
  "Qwen: Qwen4 35B A3B": 56.82,
  "Mistral: Mistral Large 4": 1000,
};

/**
 * Models AA has scored whose Hugging Face repository is not public (checked 2026-12-25): an unsigned request for its
 * metadata returns 401, so its weights cannot be downloaded. They stay off the local list.
 */
export const LOCAL_UNAVAILABLE = {
  "StepFun: Step 5": "stepfun-ai/Step-5 returns 401 to an unsigned request (not public)",
};

/**
 * The largest model one personal machine can hold: a 512 GB unified-memory machine, at 4-bit. The host's fit model
 * (packages/host/src/aa-local-models.ts) uses the same 0.61 bytes a parameter and 2 GB of context.
 */

/** The AA-only categories show only what AA scored: no owner routing, no owner's own models, no hosted-price bands. */
export const AA_ONLY_CATEGORIES = new Set(["aa_local"]);

/** A local model's parameter count in billions: the export's figure, else the reviewed one, else null. */
export function localParamsB(paramsById, modelId, name) {
  return paramsById.get(modelId) ?? LOCAL_PARAMS_OVERRIDES[name] ?? null;
}

/**
 * Why a local model stays off the list, or null when it stays: not public, or no 4-bit GGUF build on Hugging Face that
 * fits a 512 GB machine. With checkBuilds false (the finder's candidate list) only the public check applies.
 */
export function localExclusion(name, hfId, builds = LOCAL_BUILDS, checkBuilds = true) {
  if (LOCAL_UNAVAILABLE[name]) return LOCAL_UNAVAILABLE[name];
  if (!checkBuilds) return null;
  const verdict = localBuildVerdict(builds?.[hfId] ?? null);
  return verdict.ok ? null : verdict.reason;
}

/** True when a model stays off the local list: closed or unlinked, or excluded by localExclusion(). */
export function localListExcludes(m, { localBuilds = LOCAL_BUILDS, checkBuilds = true } = {}) {
  const hfId = localHuggingFaceId(m);
  if (!hfId) return true;
  return localExclusion(m?.name, hfId, localBuilds, checkBuilds) !== null;
}

/**
 * AA's Intelligence Index by model id: the first numeric aa_intelligence_index row per model, rounded to one decimal.
 * A model AA publishes no index for is absent from the map.
 */
export function aaIntelligenceIndexById(scores) {
  const out = new Map();
  for (const s of scores || []) {
    if (s.metric !== "aa_intelligence_index" || out.has(s.modelId)) continue;
    const v = Number(s.value);
    if (Number.isFinite(v)) out.set(s.modelId, Math.round(v * 10) / 10);
  }
  return out;
}

/** Where a free list's models sit across the chart: one centred column, since a price axis means nothing for them. */
export const FREE_COLUMN_LEFT = 50;

/** True when every card is in the Free band (the local list): its chart then has no hosted-price bands. */
export function isFreeOnly(cards) {
  return cards.length > 0 && cards.every((c) => c.band === "Free");
}

/** The most cards a category keeps. The AA-tested local list keeps every model it has a score for. */
export function categoryLimit(cat) {
  return cat === "aa_local" ? Infinity : CARDS_PER_CATEGORY;
}

export const CAT_METRICS = {
  // AA publishes no coding index in the export. This is our composite of the three coding benches it does publish.
  aa_coding_agent: new Set(["aa_frontiercode_2", "aa_terminal_bench_4", "aa_terminal_bench_hard"]),
  aa_frontiercode: new Set(["aa_frontiercode_2"]),
  aa_terminal_bench: new Set(["aa_terminal_bench_4"]),
  aa_terminal_bench_hard: new Set(["aa_terminal_bench_hard"]),
  aa_hle_diamond: new Set(["aa_hle_diamond"]),
  aa_gpqa: new Set(["aa_gpqa"]),
  aa_livecodebench: new Set(["aa_livecodebench"]),
  aa_scicode: new Set(["aa_scicode"]),
  aa_aime: new Set(["aa_aime_2025"]),
  aa_tau2: new Set(["aa_tau2"]),
  // Every AA benchmark on the 0-100 ratio scale. The local category keeps only open-weight models (see buildCategoryCards).
  aa_local: new Set([
    "aa_frontiercode_2", "aa_terminal_bench_4", "aa_terminal_bench_hard", "aa_hle", "aa_hle_diamond", "aa_gpqa",
    "aa_livecodebench", "aa_scicode", "aa_aime_2025", "aa_tau2", "aa_long_context_reasoning", "aa_critpt_hard",
    "aa_ifbench", "aa_mmlu_pro",
  ]),
  swebench: new Set(["swebench_resolved"]),
  aider: new Set(["polyglot_pass_rate"]),
  toolathlon: new Set(["toolathlon_verified_pass1"]),
  bfcl: new Set(["bfcl_overall_accuracy"]),
  taubench: new Set(["taubench_banking_pass1"]),
  matharena: new Set(["matharena_expected_performance"]),
  livebench_coding: new Set(["livebench_coding"]),
  livebench_agentic: new Set(["livebench_long_agentic"]),
  livebench_reasoning: new Set(["livebench_reasoning"]),
  designarena: new Set(["design_code_overall_elo"]),
  lmarena_webdev: new Set(["webdev_elo"]),
  kagi: new Set(["kagi_accuracy"]),
  coding_agentic: new Set([
    "cursorbench_4_0_score", "swebench_resolved", "polyglot_pass_rate", "livebench_coding",
    "aa_livecodebench", "aa_frontiercode_2", "aa_scicode", "livebench_long_agentic",
    "toolathlon_verified_pass1", "bfcl_overall_accuracy", "taubench_banking_pass1",
    "aa_terminal_bench_4", "aa_terminal_bench_hard", "aa_tau2",
  ]),
  coding: new Set([
    "cursorbench_4_0_score", "swebench_resolved", "polyglot_pass_rate",
    "livebench_coding", "aa_livecodebench", "aa_frontiercode_2", "aa_scicode",
  ]),
  agentic: new Set([
    "livebench_long_agentic", "toolathlon_verified_pass1", "bfcl_overall_accuracy",
    "taubench_banking_pass1", "aa_terminal_bench_4", "aa_terminal_bench_hard", "aa_tau2",
  ]),
  reasoning: new Set(["livebench_reasoning", "aa_hle_diamond", "aa_hle", "aa_long_context_reasoning", "aa_gpqa", "aa_critpt_hard"]),
  math: new Set(["matharena_expected_performance", "aa_aime_2025"]),
  knowledge: new Set(["aa_gpqa", "aa_mmlu_pro", "aa_ifbench"]),
  design: new Set(["design_code_overall_elo", "webdev_elo"]),
  overall: null,
};

export const VENDOR_NAMES = {
  anthropic: "Anthropic", openai: "OpenAI", google: "Google", "x-ai": "Grok", xai: "Grok",
  deepseek: "DeepSeek", meta: "Meta", "meta-llama": "Meta", mistralai: "Mistral", qwen: "Qwen",
  "z-ai": "Zhipu (GLM)", zhipu: "Zhipu (GLM)", amazon: "Amazon", cohere: "Cohere",
  minimax: "MiniMax", moonshotai: "Moonshot", nousresearch: "Nous", perplexity: "Perplexity",
};

/** The tier bands by output price per million tokens: three bands, Expensive from $5 up. */
export const LLM_BAND_DEFS = [
  { name: "Expensive", range: "$5.00+", min: 5, max: Infinity },
  { name: "Balanced", range: "$1.50–$5.00", min: 1.5, max: 5 },
  { name: "Savings", range: "<$1.50", min: 0, max: 1.5 },
];
export const IMAGE_BAND_DEFS = [
  { name: "Expensive", range: "$0.15+", min: 0.15, max: Infinity },
  { name: "Balanced", range: "$0.02–$0.15", min: 0.02, max: 0.15 },
  { name: "Savings", range: "<$0.02", min: 0, max: 0.02 },
];
export const bandDefsFor = (isImage) => (isImage ? IMAGE_BAND_DEFS : LLM_BAND_DEFS);

export const bandForCost = (c) => (c >= 5 ? "Expensive" : c >= 1.5 ? "Balanced" : "Savings");

/** A benchmark row's score on a 0–100 scale, or null when the row does not score. */
export function metricPct(s) {
  if (s.unit === "ratio" && Number.isFinite(s.value) && s.value > 0) return s.value * 100;
  if (
    s.unit === "elo" &&
    Number.isFinite(s.value) &&
    (s.metric === "design_code_overall_elo" || s.metric === "webdev_elo")
  ) {
    const lo = s.metric === "webdev_elo" ? 1150 : 850;
    const hi = s.metric === "webdev_elo" ? 1850 : 1500;
    return Math.max(5, Math.min(98, ((s.value - lo) / (hi - lo)) * 88 + 8));
  }
  return null;
}

function vendorOf(model, id) {
  const rawProv = String(model.provider || id.split("/")[0] || "Unknown").toLowerCase();
  return (
    VENDOR_NAMES[rawProv] || rawProv.replace(/(^|[-_])(\w)/g, (_, a, b) => (a ? " " : "") + b.toUpperCase())
  );
}
const costOf = (model) => {
  const outP = Number(model.pricing?.outputPerM ?? model.pricing?.minOutputPerM ?? 0);
  return Math.max(0.01, outP > 0 ? outP : 1);
};
const tokensOf = (model) =>
  model.contextLength ? `${Math.round(Number(model.contextLength) / 1000)}k` : "—";

/** Marks the Pareto frontier in place: no other card is cheaper and at least as good. */
function markFrontier(cards) {
  let best = -1;
  for (const c of [...cards].sort((a, b) => a.cost - b.cost || b.score - a.score)) {
    if (c.score > best) {
      c.frontier = true;
      best = c.score;
    }
  }
  return cards;
}

/** One row per benchmark: the highest score among its settings (a benchmark run at several efforts counts once). */
function bestPerBenchmark(rows) {
  const best = new Map();
  for (const r of rows) {
    const cur = best.get(r.label);
    if (!cur || r.pct > cur.pct) best.set(r.label, r);
  }
  return [...best.values()];
}

/** The cards of one benchmark category, highest score first. Chart fields are not stored here; chartFor() adds them. */
export function buildCategoryCards(
  ds,
  cat,
  {
    dataDate = String(ds?.generatedAt || "").slice(0, 10),
    limit = categoryLimit(cat),
    keepModelId = false,
    localBuilds = LOCAL_BUILDS,
    checkBuilds = true,
  } = {},
) {
  const modelsById = new Map((ds.models || []).map((m) => [m.id, m]));
  const metrics = cat === "overall" ? null : CAT_METRICS[cat];
  const localOnly = cat === "aa_local";
  const paramsById = localOnly ? paramsByModel(ds) : null;
  const byModel = new Map();
  for (const s of ds.scores || []) {
    if (!modelsById.has(s.modelId)) continue;
    if (localOnly && localListExcludes(modelsById.get(s.modelId), { localBuilds, checkBuilds })) continue;
    // AA's Intelligence Index is not a ratio benchmark, but an AA-indexed model is AA-tested: it gets a card even with no
    // ratio row, so it reaches the local list (and the finder) with no benchmark average.
    if (localOnly && s.metric === "aa_intelligence_index" && Number.isFinite(Number(s.value)) && !byModel.has(s.modelId)) {
      byModel.set(s.modelId, []);
    }
    if (metrics && !metrics.has(s.metric)) continue;
    const pct = metricPct(s);
    if (pct === null) continue;
    const arr = byModel.get(s.modelId) || [];
    arr.push({
      pct,
      label: `${s.source}:${s.metric}`,
      // AA rows often carry no effort setting. The run then used the model's default, so label it as an inference.
      effort: s.setting || INFERRED_EFFORT,
      date: s.observedAt || dataDate,
      url: s.sourceUrl || null,
    });
    byModel.set(s.modelId, arr);
  }
  // The local list is ranked by AA's Intelligence Index. A model AA publishes none for keeps its benchmark average, marked.
  const aaIndexOf = localOnly ? aaIntelligenceIndexById(ds.scores) : null;
  const list = [];
  for (const [id, rows] of byModel.entries()) {
    const m = modelsById.get(id);
    // The local list counts each benchmark once, at the model's best setting. Other categories average every row.
    const vals = localOnly ? bestPerBenchmark(rows) : rows;
    // A model with only its Intelligence Index has no benchmark rows, so it has no benchmark average.
    const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b.pct, 0) / vals.length) * 10) / 10 : null;
    // A local model runs on the owner's own hardware, so it costs nothing per task: the local list is all Free.
    const cost = localOnly ? 0 : costOf(m);
    const retired = localOnly && m.status === "retired";
    list.push({
      name: String(m.name || id),
      ...(keepModelId ? { modelId: id } : {}),
      score: aaIndexOf?.has(id) ? aaIndexOf.get(id) : avg,
      ...(localOnly ? { indexed: Boolean(aaIndexOf?.has(id)), benchAvg: avg } : {}),
      cost,
      tokens: tokensOf(m),
      steps: `${vals.length} bench${vals.length === 1 ? "" : "es"}${retired ? " · retired" : ""}`,
      vendor: vendorOf(m, id),
      band: localOnly ? "Free" : bandForCost(cost),
      frontier: false,
      provenance: vals.slice(0, 6).map((v) => ({
        label: v.label,
        score: Math.round(v.pct * 10) / 10,
        effort: v.effort,
        date: v.date,
        url: v.url,
      })),
    });
  }
  // Equal scores keep a fixed order: by name for the local list, so it does not depend on the export's row order.
  const byScore = localOnly
    ? (a, b) => b.score - a.score || a.name.localeCompare(b.name)
    : (a, b) => b.score - a.score;
  if (localOnly) {
    // Indexed models first, best index first; then the rest by benchmark average. Only indexed models can be on the frontier.
    const indexed = markFrontier(list.filter((c) => c.indexed).sort(byScore));
    return [...indexed, ...list.filter((c) => !c.indexed).sort(byScore)];
  }
  return markFrontier(list.sort(byScore).slice(0, limit));
}

/** The CursorBench reference: every effort level from the export, plus the static reference rows it has not imported. */
export function buildCursorbenchCards(ds, baseCards = []) {
  const modelsById = new Map((ds.models || []).map((m) => [m.id, m]));
  const list = [];
  const seen = new Set();
  for (const s of ds.scores || []) {
    if (s.metric !== "cursorbench_4_0_score" || !modelsById.has(s.modelId)) continue;
    if (s.unit !== "ratio" || !Number.isFinite(s.value) || s.value <= 0) continue;
    const m = modelsById.get(s.modelId);
    const score = Math.round(s.value * 1000) / 10;
    const cost = costOf(m);
    const effort = s.setting ? ` · ${s.setting}` : "";
    const name = `${String(m.name || s.modelId).replace(/^[^:]+:\s*/, "")}${effort}`;
    seen.add(name.toLowerCase());
    list.push({
      name,
      score,
      cost,
      tokens: tokensOf(m),
      steps: s.setting ? `effort: ${s.setting}` : "CursorBench",
      vendor: vendorOf(m, s.modelId),
      band: bandForCost(cost),
      frontier: false,
    });
  }
  for (const c of baseCards) {
    if (!seen.has(c.name.toLowerCase())) list.push(plainCard(c));
  }
  return markFrontier(list.sort((a, b) => b.score - a.score));
}

function plainCard(c) {
  return {
    name: c.name,
    score: c.score,
    cost: c.cost,
    tokens: c.tokens,
    steps: c.steps,
    vendor: c.vendor,
    // The band is read from the plotted cost, so a dot always sits in its own band's shaded region.
    band: bandForCost(c.cost),
    frontier: false,
  };
}

/** Every category the snapshot carries, keyed by category id. */
export function buildAllCategories(ds, { dataDate, baseCards = ladderCards(), localBuilds = LOCAL_BUILDS, checkBuilds = true } = {}) {
  const out = { cursorbench: buildCursorbenchCards(ds, baseCards) };
  for (const cat of Object.keys(CAT_METRICS)) out[cat] = buildCategoryCards(ds, cat, { dataDate, localBuilds, checkBuilds });
  return out;
}

/** The chart's scales. Score runs 0–100 up the page; cost per task runs on a log axis that fits the cards. */
export function computeScales(list, isImage = false) {
  const rawMaxScore = Math.max(100, ...list.map((c) => Number(c.score) || 0));
  const scoreCeil = Math.max(100, Math.ceil(rawMaxScore / 25) * 25);
  const yMax = scoreCeil;
  const yAt = (s) => {
    const clamped = Math.max(0, Math.min(yMax, Number(s) || 0));
    return Math.max(0, Math.min(100, ((yMax - clamped) / yMax) * 100));
  };
  const scoreTicks = [];
  const minorScores = [];
  for (let s = 0; s <= scoreCeil; s += 25) scoreTicks.push(s);
  for (let s = 10; s < scoreCeil; s += 10) {
    if (s % 25 !== 0) minorScores.push(s);
  }

  const topCost = Math.max(isImage ? 0.05 : 1, ...list.map((c) => Number(c.cost) || 0));
  const minVal = isImage ? 0.005 : 0.01;
  const minExp = Math.log10(minVal);
  const maxExp = Math.log10(topCost * 1.08);
  const costTicks = [];
  const minorCosts = [];
  for (let e = Math.floor(minExp); e <= Math.ceil(maxExp); e++) {
    const base = Math.pow(10, e);
    if (base >= minVal && base <= topCost * 1.08) costTicks.push(base);
    for (let m = 2; m <= 9; m++) {
      const v = Number((base * m).toPrecision(2));
      if (v > minVal && v <= topCost * 1.08) minorCosts.push(v);
    }
  }
  const xAt = (cost) => {
    const v = Math.max(minVal, Math.min(topCost * 1.08, Number(cost) || minVal));
    return Math.max(0, Math.min(100, ((Math.log10(v) - minExp) / (maxExp - minExp)) * 100));
  };
  return { yAt, xAt, scoreTicks, minorScores, costTicks, minorCosts, scoreCeil, topCost };
}

/**
 * The model lines: cards that share a base name (their effort levels) are joined by cost. When no model has two or
 * more cards, each vendor's cards are joined instead. Returns card indexes, cheapest first.
 */
export function curveGroups(cards) {
  const byName = new Map();
  cards.forEach((c, i) => {
    const base = String(c.name || "").split(" · ")[0].trim();
    byName.set(base, [...(byName.get(base) || []), i]);
  });
  let groups = [...byName.entries()].filter(([, idx]) => idx.length >= 2);
  if (groups.length === 0) {
    const byVendor = new Map();
    cards.forEach((c, i) => byVendor.set(c.vendor, [...(byVendor.get(c.vendor) || []), i]));
    groups = [...byVendor.entries()].filter(([, idx]) => idx.length >= 2);
  }
  return groups.map(([base, idx]) => {
    const sorted = [...idx].sort((a, b) => cards[a].cost - cards[b].cost || cards[a].score - cards[b].score);
    return { base, colour: vendorColour(cards[sorted[0]].vendor, cards), idx: sorted };
  });
}

/**
 * The chart geometry for one category, with every position in percent. `points[i]` belongs to `cards[i]`, so the view
 * can read the position of any card without any maths of its own.
 */
export function chartFor(cards, { isImage = false } = {}) {
  const { yAt, xAt, scoreTicks, minorScores, costTicks, minorCosts, topCost, scoreCeil } = computeScales(
    cards,
    isImage,
  );
  const [bExp, bBal, bSav] = bandDefsFor(isImage);
  // A list where every model is free (the local list) has no hosted-price bands: one Free band across the chart.
  const freeOnly = isFreeOnly(cards);
  const bands = freeOnly
    ? [{ name: "Free", l: 0, r: 100 }]
    : [
        { name: bSav.name, l: 0, r: xAt(bSav.max) },
        { name: bBal.name, l: xAt(bBal.min), r: xAt(bBal.max) },
        { name: bExp.name, l: xAt(bExp.min), r: 100 },
      ].filter((b) => b.r > b.l);
  return {
    scales: {
      scoreCeil,
      topCost,
      yTicks: scoreTicks.map((v) => ({ v, pos: yAt(v) })),
      minorY: minorScores.map((v) => ({ v, pos: yAt(v) })),
      xTicks: freeOnly ? [] : costTicks.map((v) => ({ v, pos: xAt(v) })),
      minorX: freeOnly ? [] : minorCosts.map((v) => ({ v, pos: xAt(v) })),
      cuts: freeOnly ? [] : [bBal.min, bExp.min].map((v) => ({ v, pos: xAt(v) })),
      bands,
    },
    points: cards.map((c) => ({
      // A local image in a mixed list sits mid-Savings, so it is not squeezed against the axis.
      left: freeOnly ? FREE_COLUMN_LEFT : isImage && c.band === "Free" ? xAt(bSav.max) / 2 : xAt(c.cost),
      top: yAt(c.score),
      colour: { company: cardColour(c, "company", cards), tier: cardColour(c, "tier", cards) },
    })),
    curves: freeOnly ? [] : curveGroups(cards),
    legend: { company: legendFor(cards, "company") },
  };
}

/** Parameter counts in billions by model id, from the export's hf_parameters rows (the first count per model). */
function paramsByModel(ds) {
  const out = new Map();
  for (const s of ds.scores || []) {
    if (s.metric !== "hf_parameters" || out.has(s.modelId)) continue;
    const n = Number(s.value);
    if (Number.isFinite(n) && n > 0) out.set(s.modelId, Math.round((n / 1e9) * 100) / 100);
  }
  return out;
}

/**
 * The whole snapshot the daily job writes: every category's cards and chart geometry, plus `aaCoding`: every model
 * with an AA coding score, not only the chart's top cards. The host reads `aaCoding` to price and score a model, so a
 * model that scores below the chart's cut still resolves to its AA numbers. A row whose weights are published also
 * carries its Hugging Face id and parameter count (`paramsB`, in billions, null when unpublished), which is how the
 * Legs sheet lists every local model AA has scored. A retired model is marked `retired`.
 */
export function buildSnapshot(ds, { savedAt = Date.now(), baseCards, localBuilds = LOCAL_BUILDS, checkBuilds = true } = {}) {
  const dataDate = String(ds?.generatedAt || "").slice(0, 10);
  const byCategory = buildAllCategories(ds, { dataDate, baseCards, localBuilds, checkBuilds });
  const charts = {};
  // A chart plots only the models that have a score to plot. The AA-tested local list plots its indexed models alone.
  for (const [cat, cards] of Object.entries(byCategory)) {
    charts[cat] = chartFor(plottedCards(cards), { isImage: false });
  }
  const modelsById = new Map((ds.models || []).map((m) => [m.id, m]));
  const paramsById = paramsByModel(ds);
  const aaCoding = buildCategoryCards(ds, "aa_coding_agent", { dataDate, limit: Infinity, keepModelId: true }).map(
    ({ name, score, cost, modelId }) => {
      const row = { name, score, cost };
      const m = modelsById.get(modelId);
      if (m?.huggingFaceId) {
        row.huggingFaceId = String(m.huggingFaceId);
        row.paramsB = paramsById.get(modelId) ?? null;
      }
      if (m?.status === "retired") row.retired = true;
      return row;
    },
  );
  // Every open-weight model AA has scored, best first. The Legs sheet and the ladder's local category both read this.
  const aaLocal = buildCategoryCards(ds, "aa_local", { dataDate, limit: Infinity, keepModelId: true, localBuilds, checkBuilds }).map(
    ({ name, score, cost, modelId, indexed, benchAvg }) => {
      const m = modelsById.get(modelId);
      const row = {
        name,
        // Only a model AA publishes an Intelligence Index for has a score. The rest are listed with none.
        score: indexed ? score : null,
        indexed: Boolean(indexed),
        cost,
        huggingFaceId: localHuggingFaceId(m),
        paramsB: localParamsB(paramsById, modelId, m?.name),
      };
      // An indexed row carries its source and the date it was read; an unscored row carries its benchmark average, marked.
      if (indexed) {
        row.indexSource = "Artificial Analysis";
        row.indexRead = dataDate;
      } else {
        row.benchAvg = benchAvg;
      }
      // The chosen 4-bit build, so the host can show its size and install it. Not attached when the builds are unchecked.
      const build = checkBuilds ? localBuilds[row.huggingFaceId] : null;
      if (build) row.build = build;
      if (m?.status === "retired") row.retired = true;
      return row;
    },
  );
  return { version: SNAPSHOT_VERSION, savedAt, dataDate, byCategory, charts, aaCoding, aaLocal };
}

/** True when the snapshot has cards for this category. The view then reads it and makes no network call. */
export function snapshotCovers(snapshot, cat) {
  return Array.isArray(snapshot?.byCategory?.[cat]) && snapshot.byCategory[cat].length > 0;
}

/** The cards a chart plots: every card, except a local model AA publishes no Intelligence Index for (listed, not plotted). */
export function plottedCards(cards) {
  return cards.filter((c) => c.indexed !== false);
}

/** The snapshot's chart for a category, or null when it has none that matches the cards it plots (older snapshots). */
export function snapshotChart(snapshot, cat) {
  const chart = snapshot?.charts?.[cat];
  const cards = snapshot?.byCategory?.[cat];
  return chart && Array.isArray(cards) && chart.points?.length === plottedCards(cards).length ? chart : null;
}
