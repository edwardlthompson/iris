/**
 * Multi-source Benchmark Ladder (Artificial Analysis Coding Agent Index primary).
 * Preserves per-source provenance (source, metric, version, effort, date, sourceUrl)
 * without collapsing disparate sources into an opaque average.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type ProvenanceScore = {
  source: string;
  metric: string;
  version?: string | null;
  effort?: string | null;
  score: number;
  date: string;
  sourceUrl: string;
};

export type MultiSourceModelRow = {
  id: string;
  model: string;
  provider: string;
  costOutPerM: number | null;
  contextLength: number | null;
  /** Primary ranking source: Artificial Analysis Coding Agent Index (0-100) + independent components. */
  aaCodingAgent: number | null;
  aaFrontierCode: ProvenanceScore | null;
  aaTerminalBench4: ProvenanceScore | null;
  aaSweAtlas: ProvenanceScore | null;
  aaIntelligence: ProvenanceScore | null;
  /** Secondary sources (never hidden, never averaged into primary, null when absent). */
  cursorBench: ProvenanceScore[];
  sweBench: ProvenanceScore | null;
  aiderPolyglot: ProvenanceScore | null;
  allScores: ProvenanceScore[];
  /** Rank disagreement indicator when AA primary rank and CursorBench rank diverge by >= 3. */
  aaRank: number | null;
  cursorBenchRank: number | null;
  disagreement: { aaRank: number; cbRank: number; delta: number } | null;
};

export type BenchmarkSortKey =
  | "aa_coding_agent"
  | "aa_frontiercode"
  | "aa_terminal_bench"
  | "cursorbench"
  | "swebench"
  | "aa_intelligence"
  | "cost";

type RawDataset = {
  generatedAt?: string;
  models?: Array<{
    id: string;
    name?: string;
    provider?: string;
    contextLength?: number;
    pricing?: { outputPerM?: number; minOutputPerM?: number };
  }>;
  scores?: Array<{
    modelId: string;
    source: string;
    metric: string;
    value: number;
    unit: string;
    observedAt?: string;
    sourceUrl?: string;
    setting?: string;
  }>;
};

function toPct(value: number, unit: string): number | null {
  if (!Number.isFinite(value)) return null;
  if (unit === "ratio" && value > 0) return Math.round(value * 1000) / 10;
  if (unit === "percent" && value > 0) return Math.round(value * 10) / 10;
  return null;
}

/** Build structured multi-source benchmark rows from LLMBenchmark.ai /v1/export dataset. */
export function buildMultiSourceLadder(dataset: RawDataset): MultiSourceModelRow[] {
  const fallbackDate = String(dataset.generatedAt ?? "").slice(0, 10);
  const byId = new Map<string, MultiSourceModelRow>();

  for (const m of dataset.models ?? []) {
    const outP = m.pricing?.outputPerM ?? m.pricing?.minOutputPerM ?? null;
    byId.set(m.id, {
      id: m.id,
      model: String(m.name ?? m.id),
      provider: String(m.provider ?? m.id.split("/")[0] ?? "Unknown"),
      costOutPerM: outP != null && Number.isFinite(outP) ? outP : null,
      contextLength:
        m.contextLength != null && Number.isFinite(m.contextLength) ? m.contextLength : null,
      aaCodingAgent: null,
      aaFrontierCode: null,
      aaTerminalBench4: null,
      aaSweAtlas: null,
      aaIntelligence: null,
      cursorBench: [],
      sweBench: null,
      aiderPolyglot: null,
      allScores: [],
      aaRank: null,
      cursorBenchRank: null,
      disagreement: null,
    });
  }

  for (const s of dataset.scores ?? []) {
    const row = byId.get(s.modelId);
    if (!row) continue;
    const pct = toPct(s.value, s.unit);
    if (pct === null) continue;
    const prov: ProvenanceScore = {
      source: s.source,
      metric: s.metric,
      version: s.metric.includes("4_1") ? "4.1" : s.metric.includes("4_0") ? "4.0" : null,
      effort: s.setting ?? null,
      score: pct,
      date: s.observedAt ?? fallbackDate,
      sourceUrl: s.sourceUrl ?? "https://llmbenchmark.ai/leaderboard",
    };
    row.allScores.push(prov);
    if (s.metric === "aa_frontiercode_2") row.aaFrontierCode = prov;
    else if (s.metric === "aa_terminal_bench_4") row.aaTerminalBench4 = prov;
    else if (s.metric === "aa_swe_atlas_qna" || s.metric === "aa_terminal_bench_hard") {
      if (!row.aaSweAtlas || s.metric === "aa_swe_atlas_qna") row.aaSweAtlas = prov;
    } else if (s.metric === "aa_hle_diamond" || s.metric === "aa_gpqa") {
      if (!row.aaIntelligence || s.metric === "aa_hle_diamond") row.aaIntelligence = prov;
    } else if (s.source === "cursorbench") {
      row.cursorBench.push(prov);
    } else if (s.metric === "swebench_resolved") {
      row.sweBench = prov;
    } else if (s.metric === "polyglot_pass_rate") {
      row.aiderPolyglot = prov;
    }
  }

  // Compute primary AA Coding Agent Index from its independent AA components only (never mixed with secondary sources).
  const rows: MultiSourceModelRow[] = [];
  for (const row of byId.values()) {
    if (row.allScores.length === 0) continue;
    const comps = [
      row.aaFrontierCode?.score,
      row.aaTerminalBench4?.score,
      row.aaSweAtlas?.score,
    ].filter((v): v is number => typeof v === "number");
    if (comps.length > 0) {
      row.aaCodingAgent = Math.round((comps.reduce((a, b) => a + b, 0) / comps.length) * 10) / 10;
    }
    row.cursorBench.sort((a, b) => b.score - a.score);
    rows.push(row);
  }

  // Default AA ranking: AA Coding Agent Index desc -> Terminal-Bench 4 desc -> FrontierCode desc -> cost asc.
  sortMultiSourceLadder(rows, "aa_coding_agent");
  let aaR = 1;
  for (const r of rows) {
    if (r.aaCodingAgent != null) r.aaRank = aaR++;
  }

  // CursorBench ranking & disagreement indicator (|aaRank - cbRank| >= 3).
  const cbSorted = rows
    .filter((r) => r.cursorBench.length > 0)
    .sort((a, b) => (b.cursorBench[0]?.score ?? 0) - (a.cursorBench[0]?.score ?? 0));
  cbSorted.forEach((r, i) => {
    r.cursorBenchRank = i + 1;
    if (r.aaRank != null) {
      const delta = r.aaRank - r.cursorBenchRank;
      if (Math.abs(delta) >= 3) {
        r.disagreement = { aaRank: r.aaRank, cbRank: r.cursorBenchRank, delta };
      }
    }
  });

  return rows;
}

export type AaRoutingCategory =
  | "aa_coding_agent"
  | "aa_terminal_bench"
  | "aa_frontiercode"
  | "aa_reasoning"
  | "aa_math"
  | "aa_knowledge"
  | "aa_agentic"
  | "design";

export type PromptClassification = {
  category: AaRoutingCategory;
  confidence: number;
  signals: string[];
};

const AA_CATEGORY_METRICS: Record<AaRoutingCategory, Set<string>> = {
  aa_coding_agent: new Set([
    "aa_frontiercode_2",
    "aa_terminal_bench_4",
    "aa_swe_atlas_qna",
    "aa_terminal_bench_hard",
  ]),
  aa_terminal_bench: new Set(["aa_terminal_bench_4", "aa_terminal_bench_hard"]),
  aa_frontiercode: new Set(["aa_frontiercode_2", "aa_livecodebench", "aa_scicode"]),
  aa_reasoning: new Set([
    "aa_hle_diamond",
    "aa_hle",
    "aa_long_context_reasoning",
    "aa_critpt_hard",
  ]),
  aa_math: new Set(["aa_aime_2025", "matharena_expected_performance"]),
  aa_knowledge: new Set(["aa_gpqa", "aa_mmlu_pro", "aa_ifbench"]),
  aa_agentic: new Set(["aa_terminal_bench_4", "toolathlon_verified_pass1", "aa_tau2"]),
  design: new Set(["design_code_overall_elo", "webdev_elo"]),
};

/** Normalize any model label/id (e.g. "Anthropic: Claude Opus 5.5", "Venice · DeepSeek V4 Pro", "pool:venice/claude-sonnet-5-5") to a canonical key. */
export function canonicalModelKey(name: string): string {
  return (
    String(name || "")
      .toLowerCase()
      .replace(
        /^(venice|openrouter|antigravity|grok\s+build|muse\s+code|litellm\s+pool|local|ollama)\s*·\s*/i,
        "",
      )
      .replace(/\s*\((?:cloudroom\s+gguf|gguf|uncensored|abliterated)\)/gi, "")
      .replace(
        /^(?:(venice|openrouter|pool|claude|ag|cursor|grok|openai|anthropic|google|deepseek|meta|qwen|z-ai|mistralai|moonshotai|minimax)[/:]\s*)+/i,
        "",
      )
      // Venice writes its vendor with a hyphen ("z-ai-glm-5-3", "openai-gpt-54"); AA writes it with a colon.
      .replace(/^(?:(z-ai|zai-org|openai|google|xiaomi)-)+/, "")
      // Venice writes GPT 5.4 as "gpt-54": split the two digits, so it meets AA "GPT-5.4".
      .replace(/\bgpt-(\d)(\d)\b/g, "gpt-$1-$2")
      .replace(/^[^:]+:\s*/, "")
      .replace(/\s*·\s*(low|medium|high|xhigh|max|minimal)$/i, "")
      // AA marks a build with a parenthesised date: "Qwen3.8 Max (0902)" is the model Venice lists as "qwen-3-8-max".
      .replace(/\s*\(\d{4}\)\s*$/, "")
      .replace(/[^a-z0-9]+/g, " ")
      // "qwen3" (AA) and "qwen-3" (Venice) both become "qwen 3", so the two names meet on one key.
      .replace(/([a-z])(\d)/g, "$1 $2")
      .replace(/\s+/g, " ")
      .trim()
      // Trailing words that name the same weights: an instruct or "-it" build, or a faster serving of the same model.
      .replace(/(?: (?:instruct|it|fast|ultrafast|highspeed|api))+$/, "")
  );
}

const SIGNAL_RULES: Array<{ cat: AaRoutingCategory; weight: number; re: RegExp; tag: string }> = [
  // Multi-file coding agent & debugging
  {
    cat: "aa_coding_agent",
    weight: 3,
    re: /\b(fix|debug|bug|failing\s+test|refactor|implement|wire|multi-file|codebase|pull\s+request|commit|merge)\b/i,
    tag: "code-agent",
  },
  {
    cat: "aa_coding_agent",
    weight: 2,
    re: /\b(typescript|javascript|python|rust|java|vitest|pytest|eslint|lint|build|compile)\b/i,
    tag: "dev-stack",
  },
  // Terminal / ops / CLI
  {
    cat: "aa_terminal_bench",
    weight: 3.5,
    re: /\b(shell|bash|powershell|pwsh|terminal|docker|kubectl|adb|gradle|systemd|nginx|port\s+\d+|netstat|process|daemon|install|env\s+var|cli)\b/i,
    tag: "terminal-ops",
  },
  // Pure algorithms / code synthesis
  {
    cat: "aa_frontiercode",
    weight: 3,
    re: /\b(algorithm|dynamic\s+programming|graph|tree|binary\s+search|regex|sql\s+query|parser|leetcode|time\s+complexity|o\(n)\b/i,
    tag: "algo-code",
  },
  // Math / proofs
  {
    cat: "aa_math",
    weight: 4,
    re: /\b(prove|theorem|integral|derivative|differential\s+equation|eigenvalue|matrix|calculus|probability|combinatorics|number\s+theory|algebra|formula)\b/i,
    tag: "math",
  },
  // Deep reasoning / architecture
  {
    cat: "aa_reasoning",
    weight: 3.5,
    re: /\b(deep\s+reasoning|tradeoff|trade-off|architect|root\s+cause|deduce|logic\s+puzzle|strategy|evaluate\s+options|compare\s+approaches|why\s+does)\b/i,
    tag: "reasoning",
  },
  // Knowledge / research / Q&A
  {
    cat: "aa_knowledge",
    weight: 3,
    re: /\b(explain|what\s+is|who\s+is|history\s+of|define|summarize|facts|biology|physics|chemistry|economics|law|medical|research)\b/i,
    tag: "knowledge",
  },
  // Agentic workflows / orchestration
  {
    cat: "aa_agentic",
    weight: 3.5,
    re: /\b(autonomous|multi-step|orchestrat|workflow|pipeline|tool\s*call|subagent|end-to-end|verify\s+and\s+fix|deploy\s+and\s+test)\b/i,
    tag: "agentic",
  },
  // Visual UI / Design
  {
    cat: "design",
    weight: 3.5,
    re: /\b(css|layout|ui|ux|design|palette|color|colour|theme|chart|graph|svg|responsive|animation|beautiful|mockup|styling|font|spacing)\b/i,
    tag: "design-ui",
  },
];

/** Continuous 0-100 complexity score so every rung on an N-model frontier is addressable. */
export function computePromptComplexity(text: string): number {
  const t = String(text || "").trim();
  if (!t) return 10;
  const words = t.split(/\s+/).length;
  let score = 20;
  if (
    words <= 6 &&
    !/\b(fix|debug|refactor|implement|build|architect|security|migrate)\b/i.test(t)
  ) {
    return 8;
  }
  if (
    /\b(say ok|hello|hi|thanks|status|what is|who is|define|typo|rename)\b/i.test(t) &&
    words <= 18
  ) {
    return 12;
  }
  if (
    /\b(architect|cryptograph|security|race condition|deadlock|prove|theorem|novel|distributed|multi-repo)\b/i.test(
      t,
    )
  ) {
    score = 84;
  } else if (
    /\b(refactor|debug|failing test|multi-file|pipeline|workflow|orchestrat|end-to-end|implement)\b/i.test(
      t,
    )
  ) {
    score = 56;
  } else if (/\b(fix|update|add|edit|css|docs|readme|button|style|summarize)\b/i.test(t)) {
    score = 32;
  }
  if (words > 80) score += 12;
  else if (words > 35) score += 6;
  return Math.max(0, Math.min(100, score));
}

/** Weighted multi-signal prompt classifier targeting Artificial Analysis benchmark categories. */
export function classifyPromptForAA(text: string): PromptClassification {
  const scores: Record<AaRoutingCategory, number> = {
    aa_coding_agent: 0,
    aa_terminal_bench: 0,
    aa_frontiercode: 0,
    aa_reasoning: 0,
    aa_math: 0,
    aa_knowledge: 0,
    aa_agentic: 0,
    design: 0,
  };
  const signals: string[] = [];
  for (const rule of SIGNAL_RULES) {
    const m = text.match(new RegExp(rule.re.source, "gi"));
    if (m && m.length > 0) {
      scores[rule.cat] += rule.weight * Math.min(2, 1 + (m.length - 1) * 0.4);
      signals.push(`${rule.tag}(${m.length})`);
    }
  }
  let bestCat: AaRoutingCategory = "aa_coding_agent";
  let bestScore = 0;
  let total = 0;
  for (const [cat, val] of Object.entries(scores) as Array<[AaRoutingCategory, number]>) {
    total += val;
    if (val > bestScore) {
      bestScore = val;
      bestCat = cat;
    }
  }
  const confidence = total > 0 ? Math.round((bestScore / total) * 100) / 100 : 0.5;
  return { category: bestCat, confidence, signals };
}

export type AaCategoryLadders = Record<AaRoutingCategory, Record<string, number>>;

/** Build normalized canonical-model -> score (0-100) ladders for every AA routing category. */
export function buildAaCategoryLadders(dataset: RawDataset): AaCategoryLadders {
  const modelsById = new Map((dataset.models ?? []).map((m) => [m.id, m]));
  const out = {} as AaCategoryLadders;
  for (const [cat, metrics] of Object.entries(AA_CATEGORY_METRICS) as Array<
    [AaRoutingCategory, Set<string>]
  >) {
    const buckets = new Map<string, number[]>();
    for (const s of dataset.scores ?? []) {
      if (!modelsById.has(s.modelId) || !metrics.has(s.metric)) continue;
      let pct = toPct(s.value, s.unit);
      if (pct === null && s.unit === "elo" && Number.isFinite(s.value)) {
        const lo = s.metric === "webdev_elo" ? 1150 : 850;
        const hi = s.metric === "webdev_elo" ? 1850 : 1500;
        pct = Math.max(5, Math.min(98, ((s.value - lo) / (hi - lo)) * 88 + 8));
      }
      if (pct === null) continue;
      const arr = buckets.get(s.modelId) ?? [];
      arr.push(pct);
      buckets.set(s.modelId, arr);
    }
    const map: Record<string, number> = {};
    for (const [id, vals] of buckets.entries()) {
      const m = modelsById.get(id)!;
      const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
      const k1 = canonicalModelKey(m.name ?? id);
      const k2 = canonicalModelKey(id);
      if (k1) map[k1] = Math.max(map[k1] ?? 0, avg);
      if (k2) map[k2] = Math.max(map[k2] ?? 0, avg);
    }
    out[cat] = map;
  }
  return out;
}

type AaLadderCache = { at: number; ladders: AaCategoryLadders };

const AA_EXPORT_URL = "https://api.llmbenchmark.ai/v1/export";
/** The export is about 31 MB, so it gets a generous timeout. A slow fetch must not stall a status reply for long. */
const AA_EXPORT_TIMEOUT_MS = 30_000;
const AA_LADDER_TTL_MS = 6 * 60 * 60 * 1000;
/** After a failed fetch, do not try again for this long. Callers get the last good copy, or null, meanwhile. */
const AA_RETRY_AFTER_FAILURE_MS = 60_000;

let cachedAaLadders: AaLadderCache | null = null;
let diskCacheLoaded = false;
let inflightAaFetch: Promise<AaCategoryLadders | null> | null = null;
let lastAaFailureAt = 0;

/** Last good ladders, kept beside the other Iris state, so a failed fetch never empties every score. */
function aaLadderCachePath(): string {
  const base = process.env.IRIS_HOME?.trim() || path.join(os.homedir(), ".iris");
  return path.join(base, "aa-ladders-cache.json");
}

function readDiskAaLadders(): AaLadderCache | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(aaLadderCachePath(), "utf8"),
    ) as Partial<AaLadderCache>;
    if (typeof parsed.at !== "number" || !parsed.ladders || typeof parsed.ladders !== "object") {
      return null;
    }
    return { at: parsed.at, ladders: parsed.ladders as AaCategoryLadders };
  } catch {
    return null;
  }
}

function writeDiskAaLadders(entry: AaLadderCache): void {
  try {
    fs.mkdirSync(path.dirname(aaLadderCachePath()), { recursive: true });
    fs.writeFileSync(aaLadderCachePath(), JSON.stringify(entry));
  } catch {
    // Best effort: the in-memory copy still serves this run.
  }
}

async function fetchAaLadders(fetchImpl: typeof fetch): Promise<AaCategoryLadders | null> {
  try {
    const res = await fetchImpl(AA_EXPORT_URL, {
      signal: AbortSignal.timeout(AA_EXPORT_TIMEOUT_MS),
    });
    const json = res.ok ? ((await res.json()) as { dataset?: RawDataset }) : null;
    if (!json?.dataset) return null;
    const ladders = buildAaCategoryLadders(json.dataset);
    cachedAaLadders = { at: Date.now(), ladders };
    // Only the real endpoint is written to disk, so a test with a stub fetch never touches the home folder.
    if (fetchImpl === fetch) writeDiskAaLadders(cachedAaLadders);
    return ladders;
  } catch {
    return null;
  }
}

/** One fetch at a time. Failures start the retry backoff. Resolves to null when nothing could be fetched. */
function refreshAaLadders(fetchImpl: typeof fetch): Promise<AaCategoryLadders | null> {
  inflightAaFetch ??= fetchAaLadders(fetchImpl).then((ladders) => {
    if (!ladders) lastAaFailureAt = Date.now();
    inflightAaFetch = null;
    return ladders;
  });
  return inflightAaFetch;
}

/**
 * The live AA per-category ladders from LLMBenchmark.ai /v1/export.
 * Fresh (under 6h) answers come from memory. A stale copy answers at once and refreshes in the background, so a
 * status reply never waits on the 31 MB export once any copy exists. The last good copy survives a restart on disk.
 * With no copy at all, the first fetch is awaited, and a failed fetch is not retried for a minute.
 */
export async function getLiveAaCategoryLadders(
  fetchImpl: typeof fetch = fetch,
): Promise<AaCategoryLadders | null> {
  if (!diskCacheLoaded) {
    diskCacheLoaded = true;
    cachedAaLadders ??= readDiskAaLadders();
  }
  const cached = cachedAaLadders;
  if (cached && Date.now() - cached.at < AA_LADDER_TTL_MS) return cached.ladders;
  if (cached) {
    void refreshAaLadders(fetchImpl);
    return cached.ladders;
  }
  if (Date.now() - lastAaFailureAt < AA_RETRY_AFTER_FAILURE_MS) return null;
  return refreshAaLadders(fetchImpl);
}

/** Sort rows in-place by primary AA index or any user-selected override key. */
export function sortMultiSourceLadder(
  rows: MultiSourceModelRow[],
  key: BenchmarkSortKey,
): MultiSourceModelRow[] {
  const num = (v: number | null | undefined, fallback = -1) =>
    typeof v === "number" ? v : fallback;
  return rows.sort((a, b) => {
    if (key === "cost") {
      return (
        num(a.costOutPerM, Infinity) - num(b.costOutPerM, Infinity) ||
        num(b.aaCodingAgent) - num(a.aaCodingAgent)
      );
    }
    if (key === "aa_frontiercode")
      return num(b.aaFrontierCode?.score) - num(a.aaFrontierCode?.score);
    if (key === "aa_terminal_bench")
      return num(b.aaTerminalBench4?.score) - num(a.aaTerminalBench4?.score);
    if (key === "cursorbench") return num(b.cursorBench[0]?.score) - num(a.cursorBench[0]?.score);
    if (key === "swebench") return num(b.sweBench?.score) - num(a.sweBench?.score);
    if (key === "aa_intelligence")
      return num(b.aaIntelligence?.score) - num(a.aaIntelligence?.score);
    // Default: AA Coding Agent Index -> Terminal-Bench 4 -> FrontierCode-AA -> cost asc
    return (
      num(b.aaCodingAgent) - num(a.aaCodingAgent) ||
      num(b.aaTerminalBench4?.score) - num(a.aaTerminalBench4?.score) ||
      num(b.aaFrontierCode?.score) - num(a.aaFrontierCode?.score) ||
      num(a.costOutPerM, Infinity) - num(b.costOutPerM, Infinity)
    );
  });
}
