#!/usr/bin/env node
/**
 * Daily benchmark refresher for Iris.
 * Checks apps/phone/www/ladder-snapshot.json; if missing or older than 24h (or --force),
 * downloads fresh multi-source scores (Artificial Analysis, CursorBench, SWE-bench, Aider,
 * Toolathlon, BFCL, tau-bench, MathArena, LiveBench, Design Arena, LMArena, Kagi) from
 * https://api.llmbenchmark.ai/v1/export and writes the pre-cached snapshot.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SNAPSHOT_PATH = join(process.cwd(), "apps", "phone", "www", "ladder-snapshot.json");
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const force = process.argv.includes("--force");

const VENDOR_NAMES = {
  anthropic: "Anthropic", openai: "OpenAI", google: "Google", "x-ai": "Grok", xai: "Grok",
  deepseek: "DeepSeek", meta: "Meta", "meta-llama": "Meta", mistralai: "Mistral", qwen: "Qwen",
  "z-ai": "Zhipu (GLM)", zhipu: "Zhipu (GLM)", amazon: "Amazon", cohere: "Cohere",
  minimax: "MiniMax", moonshotai: "Moonshot", nousresearch: "Nous", perplexity: "Perplexity",
};

const CAT_METRICS = {
  aa_coding_agent: new Set(["aa_frontiercode_2", "aa_terminal_bench_4", "aa_swe_atlas_qna", "aa_terminal_bench_hard"]),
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

const bandForCost = (c) => (c >= 5 ? "Max" : c >= 3.5 ? "Performance" : c >= 1.5 ? "Balanced" : "Savings");

export function snapshotAgeMs(path = SNAPSHOT_PATH) {
  if (!existsSync(path)) return Infinity;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed.savedAt === "number") return Date.now() - parsed.savedAt;
  } catch {}
  return Date.now() - statSync(path).mtimeMs;
}

export async function refreshBenchmarksIfStale({ forceRefresh = false } = {}) {
  const ageMs = snapshotAgeMs(SNAPSHOT_PATH);
  if (!forceRefresh && ageMs < MAX_AGE_MS) {
    const hrs = (ageMs / 3_600_000).toFixed(1);
    console.log(`Benchmarks are fresh (${hrs}h old < 24h); skipping scan.`);
    return { refreshed: false, ageHours: Number(hrs) };
  }
  console.log("Benchmarks older than 24h (or forced) — scanning LLMBenchmark.ai /v1/export...");
  const res = await fetch("https://api.llmbenchmark.ai/v1/export");
  if (!res.ok) throw new Error(`LLMBenchmark.ai export HTTP ${res.status}`);
  const d = await res.json();
  const ds = d.dataset;
  const modelsById = new Map((ds.models || []).map((m) => [m.id, m]));
  const dataDate = String(ds.generatedAt || "").slice(0, 10);
  const byCategory = {};

  for (const [cat, metrics] of Object.entries(CAT_METRICS)) {
    const byModel = new Map();
    for (const s of ds.scores || []) {
      if (!modelsById.has(s.modelId)) continue;
      if (metrics && !metrics.has(s.metric)) continue;
      let pct = null;
      if (s.unit === "ratio" && Number.isFinite(s.value) && s.value > 0) pct = s.value * 100;
      else if (
        s.unit === "elo" &&
        Number.isFinite(s.value) &&
        (s.metric === "design_code_overall_elo" || s.metric === "webdev_elo")
      ) {
        const lo = s.metric === "webdev_elo" ? 1150 : 850;
        const hi = s.metric === "webdev_elo" ? 1850 : 1500;
        pct = Math.max(5, Math.min(98, ((s.value - lo) / (hi - lo)) * 88 + 8));
      }
      if (pct === null) continue;
      const arr = byModel.get(s.modelId) || [];
      arr.push({
        pct,
        label: `${s.source}:${s.metric}`,
        effort: s.setting || null,
        date: s.observedAt || dataDate,
        url: s.sourceUrl || null,
      });
      byModel.set(s.modelId, arr);
    }
    const list = [];
    for (const [id, vals] of byModel.entries()) {
      const m = modelsById.get(id);
      const avg = Math.round((vals.reduce((a, b) => a + b.pct, 0) / vals.length) * 10) / 10;
      const outP = Number(m.pricing?.outputPerM ?? m.pricing?.minOutputPerM ?? 0);
      const cost = Math.max(0.01, outP > 0 ? outP : 1);
      const rawProv = String(m.provider || id.split("/")[0] || "Unknown").toLowerCase();
      const vendor =
        VENDOR_NAMES[rawProv] || rawProv.replace(/(^|[-_])(\w)/g, (_, a, b) => (a ? " " : "") + b.toUpperCase());
      list.push({
        name: String(m.name || id),
        score: avg,
        cost,
        tokens: m.contextLength ? `${Math.round(Number(m.contextLength) / 1000)}k` : "—",
        steps: `${vals.length} bench${vals.length === 1 ? "" : "es"}`,
        vendor,
        band: bandForCost(cost),
        frontier: false,
        provenance: vals.slice(0, 4).map((v) => ({
          label: v.label,
          score: Math.round(v.pct * 10) / 10,
          effort: v.effort,
          date: v.date,
          url: v.url,
        })),
      });
    }
    const top = list.sort((a, b) => b.score - a.score).slice(0, 75);
    let best = -1;
    for (const c of [...top].sort((a, b) => a.cost - b.cost || b.score - a.score)) {
      if (c.score > best) {
        c.frontier = true;
        best = c.score;
      }
    }
    byCategory[cat] = top;
  }

  const snap = { savedAt: Date.now(), dataDate, byCategory };
  writeFileSync(SNAPSHOT_PATH, JSON.stringify(snap), "utf8");
  console.log(`Updated ladder-snapshot.json (${Object.keys(byCategory).length} categories, dataDate=${dataDate}).`);
  return { refreshed: true, dataDate, categories: Object.keys(byCategory).length };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("refresh-benchmarks.mjs")) {
  refreshBenchmarksIfStale({ forceRefresh: force }).catch((err) => {
    console.error("Benchmark refresh failed:", err);
    process.exit(1);
  });
}
