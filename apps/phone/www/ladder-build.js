// The benchmark ladder's build step: pure (no DOM, no network), so the daily job and the tests share it.
// scripts/refresh-benchmarks.mjs runs buildSnapshot() over the LLMBenchmark.ai export once a day and writes
// ladder-snapshot.json: every category's cards AND its chart geometry (positions, scales, curves, colours, legend).
// The phone only reads that file. ladder-view.js calls the same functions for one category, and only when the
// snapshot does not cover it.
import { cardColour, legendFor, vendorColour } from "./ladder-access.js";
import { ladderCards } from "./ladder-model.js";

export const EXPORT_URL = "https://api.llmbenchmark.ai/v1/export";
/** How long the phone waits on the live export before it gives up (only used when the snapshot lacks a category). */
export const EXPORT_TIMEOUT_MS = 8000;
export const SNAPSHOT_VERSION = 3;
/** The effort shown for a benchmark row whose source gives no effort setting. */
export const INFERRED_EFFORT = "default, inferred";
/** The most cards any one category keeps, for readability. */
export const CARDS_PER_CATEGORY = 75;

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

/** The cards of one benchmark category, highest score first. Chart fields are not stored here; chartFor() adds them. */
export function buildCategoryCards(
  ds,
  cat,
  { dataDate = String(ds?.generatedAt || "").slice(0, 10), limit = CARDS_PER_CATEGORY } = {},
) {
  const modelsById = new Map((ds.models || []).map((m) => [m.id, m]));
  const metrics = cat === "overall" ? null : CAT_METRICS[cat];
  const byModel = new Map();
  for (const s of ds.scores || []) {
    if (!modelsById.has(s.modelId)) continue;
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
  const list = [];
  for (const [id, vals] of byModel.entries()) {
    const m = modelsById.get(id);
    const avg = Math.round((vals.reduce((a, b) => a + b.pct, 0) / vals.length) * 10) / 10;
    const cost = costOf(m);
    list.push({
      name: String(m.name || id),
      score: avg,
      cost,
      tokens: tokensOf(m),
      steps: `${vals.length} bench${vals.length === 1 ? "" : "es"}`,
      vendor: vendorOf(m, id),
      band: bandForCost(cost),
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
  return markFrontier(list.sort((a, b) => b.score - a.score).slice(0, limit));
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
export function buildAllCategories(ds, { dataDate, baseCards = ladderCards() } = {}) {
  const out = { cursorbench: buildCursorbenchCards(ds, baseCards) };
  for (const cat of Object.keys(CAT_METRICS)) out[cat] = buildCategoryCards(ds, cat, { dataDate });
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
  const bands = [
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
      xTicks: costTicks.map((v) => ({ v, pos: xAt(v) })),
      minorX: minorCosts.map((v) => ({ v, pos: xAt(v) })),
      cuts: [bBal.min, bExp.min].map((v) => ({ v, pos: xAt(v) })),
      bands,
    },
    points: cards.map((c) => ({
      left: xAt(c.cost),
      top: yAt(c.score),
      colour: { company: cardColour(c, "company", cards), tier: cardColour(c, "tier", cards) },
    })),
    curves: curveGroups(cards),
    legend: { company: legendFor(cards, "company") },
  };
}

/**
 * The whole snapshot the daily job writes: every category's cards and chart geometry, plus `aaCoding`: every model
 * with an AA coding score, not only the chart's top cards. The host reads `aaCoding` to price and score a model, so a
 * model that scores below the chart's cut still resolves to its AA numbers.
 */
export function buildSnapshot(ds, { savedAt = Date.now(), baseCards } = {}) {
  const dataDate = String(ds?.generatedAt || "").slice(0, 10);
  const byCategory = buildAllCategories(ds, { dataDate, baseCards });
  const charts = {};
  for (const [cat, cards] of Object.entries(byCategory)) charts[cat] = chartFor(cards, { isImage: false });
  const aaCoding = buildCategoryCards(ds, "aa_coding_agent", { dataDate, limit: Infinity }).map(
    ({ name, score, cost }) => ({ name, score, cost }),
  );
  return { version: SNAPSHOT_VERSION, savedAt, dataDate, byCategory, charts, aaCoding };
}

/** True when the snapshot has cards for this category. The view then reads it and makes no network call. */
export function snapshotCovers(snapshot, cat) {
  return Array.isArray(snapshot?.byCategory?.[cat]) && snapshot.byCategory[cat].length > 0;
}

/** The snapshot's chart for a category, or null when it has none that matches the cards (older snapshots). */
export function snapshotChart(snapshot, cat) {
  const chart = snapshot?.charts?.[cat];
  const cards = snapshot?.byCategory?.[cat];
  return chart && Array.isArray(cards) && chart.points?.length === cards.length ? chart : null;
}
