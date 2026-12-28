import type { PoolPrivacy } from "@iris/protocol";
import { buildPoolLadderModels, formatPoolLabel } from "./pool-models.js";
import { findLocalCatalogEntry } from "./local-llm-catalog.js";
import { aaPriceOf, aaStaticScoreOf, tierForModel } from "./aa-tier.js";
import { aaScoreOf, type AaScores } from "./aa-order.js";

/** Best model at each tier, then the next one down when quota is gone. */

export type LadderModel = {
  id: string;
  leg:
    | "cursor"
    | "antigravity"
    | "claude"
    | "pool"
    | "grok"
    | "muse"
    | "codex"
    | "ollama"
    | "llamacpp";
  /** The tier, from the model's AA output price (see aa-tier.ts) or "free" for local models. */
  level: "free" | "expensive" | "balanced" | "savings";
  label: string;
  quota: string;
  effort?: string;
  /** The static AA coding score, when AA lists the model. The live AA ladder orders the models; this is the fallback. */
  score?: number;
  /** Recency-aware local model score (or manual override) when priced locally at $0 (S93-03). */
  localScore?: number;
  pickerLabel?: string;
  remainingPct: number;
  /** Minutes until a model that refused for usage credits is tried again. */
  heldMinutes?: number;
};

/**
 * The model rows. A row carries no tier or score: the tier comes from the AA price (aa-tier.ts), so this table never
 * reads CursorBench. Rows AA does not price are tiered by their effort word or name.
 */
const ROWS: Omit<LadderModel, "remainingPct" | "level" | "score">[] = [
  {
    id: "claude:haiku-5.5",
    leg: "claude",
    label: "Claude Haiku 5.5",
    quota: "claude",
    effort: "max",
  },
  {
    id: "claude:sonnet-5.5",
    leg: "claude",
    label: "Claude Sonnet 5.5",
    quota: "claude",
    effort: "xhigh",
  },
  {
    id: "claude:opus-5.5",
    leg: "claude",
    label: "Claude Opus 5.5",
    quota: "claude",
    effort: "high",
  },
  {
    id: "claude:fable-5.2",
    leg: "claude",
    label: "Claude Fable 5.2",
    quota: "claude",
    effort: "max",
  },
  {
    id: "ag:claude-opus-5.5:high",
    leg: "antigravity",
    label: "Antigravity · Claude Opus 5.5 High",
    quota: "ag-claudegpt",
    effort: "high",
    pickerLabel: "Claude Opus 5.5",
  },
  {
    id: "ag:claude-opus-5.5",
    leg: "antigravity",
    label: "Antigravity · Claude Opus 5.5",
    quota: "ag-claudegpt",
    effort: "medium",
    pickerLabel: "Claude Opus 5.5",
  },
  {
    id: "ag:claude-sonnet-5.5",
    leg: "antigravity",
    label: "Antigravity · Claude Sonnet 5.5",
    quota: "ag-claudegpt",
    effort: "medium",
    pickerLabel: "Claude Sonnet 5.5",
  },
  {
    id: "ag:claude",
    leg: "antigravity",
    label: "Antigravity · Claude",
    quota: "ag-claudegpt",
    effort: "low",
    pickerLabel: "Claude Sonnet 5.5",
  },
  {
    id: "ag:gemini-4-neon",
    leg: "antigravity",
    label: "Antigravity · Gemini 4 Neon",
    quota: "ag-gemini",
    effort: "medium",
    pickerLabel: "Gemini 4 Neon",
  },
  {
    id: "ag:gemini-4-carbon",
    leg: "antigravity",
    label: "Antigravity · Gemini 4 Carbon",
    quota: "ag-gemini",
    effort: "medium",
    pickerLabel: "Gemini 4 Carbon",
  },
  {
    id: "ag:gemini-4-hydrogen",
    leg: "antigravity",
    label: "Antigravity · Gemini 4 Hydrogen",
    quota: "ag-gemini",
    effort: "medium",
    pickerLabel: "Gemini 4 Hydrogen",
  },
  {
    id: "ag:gemini-helium",
    leg: "antigravity",
    label: "Antigravity · Gemini Helium",
    quota: "ag-gemini",
    effort: "medium",
    pickerLabel: "Gemini Helium",
  },
  {
    id: "ag:gpt-oss-120b",
    leg: "antigravity",
    label: "Antigravity · GPT-OSS 120B",
    quota: "ag-claudegpt",
    pickerLabel: "GPT-OSS 120B",
  },
  {
    id: "grok-4.7:low",
    leg: "cursor",
    label: "Grok 4.7 · low",
    quota: "cursor",
    effort: "low",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "grok-4.7:medium",
    leg: "cursor",
    label: "Grok 4.7 · medium",
    quota: "cursor",
    effort: "medium",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "grok-4.7:high",
    leg: "cursor",
    label: "Grok 4.7 · high",
    quota: "cursor",
    effort: "high",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "grok-4.7:xhigh",
    leg: "cursor",
    label: "Grok 4.7 · xhigh",
    quota: "cursor",
    effort: "xhigh",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "grok-build:low",
    leg: "grok",
    label: "Grok Build · Grok 4.7 · low",
    quota: "grok",
    effort: "low",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "grok-build:medium",
    leg: "grok",
    label: "Grok Build · Grok 4.7 · medium",
    quota: "grok",
    effort: "medium",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "grok-build:high",
    leg: "grok",
    label: "Grok Build · Grok 4.7 · high",
    quota: "grok",
    effort: "high",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "grok-build:xhigh",
    leg: "grok",
    label: "Grok Build · Grok 4.7 · xhigh",
    quota: "grok",
    effort: "xhigh",
    pickerLabel: "Grok 4.7",
  },
  {
    id: "ag:flash",
    leg: "antigravity",
    label: "Antigravity · Gemini Flash",
    quota: "ag-gemini",
    effort: "low",
    pickerLabel: "Gemini 3.8 Flash",
  },
  {
    id: "muse:wonder",
    leg: "muse",
    label: "Muse Code · Muse Wonder",
    quota: "muse",
    effort: "high",
    pickerLabel: "Muse Wonder",
  },
  {
    id: "muse:spark-1.3",
    leg: "muse",
    label: "Muse Code · Muse Spark 1.3",
    quota: "muse",
    effort: "high",
    pickerLabel: "Muse Spark 1.3",
  },
  {
    id: "muse:spark-1.2",
    leg: "muse",
    label: "Muse Code · Muse Spark 1.2",
    quota: "muse",
    effort: "medium",
    pickerLabel: "Muse Spark 1.2",
  },
  {
    id: "muse:spark-1.1",
    leg: "muse",
    label: "Muse Code · Muse Spark 1.1",
    quota: "muse",
    effort: "medium",
    pickerLabel: "Muse Spark 1.1",
  },
  {
    id: "muse:ember-1.1",
    leg: "muse",
    label: "Muse Code · Muse Ember 1.1",
    quota: "muse",
    effort: "low",
    pickerLabel: "Muse Ember 1.1",
  },
  {
    id: "muse:ember-1.0",
    leg: "muse",
    label: "Muse Code · Muse Ember",
    quota: "muse",
    effort: "low",
    pickerLabel: "Muse Ember 1.0",
  },
  // The Codex leg's own models: the four in its bundled catalog (codex-leg.ts), with the labels that catalog uses.
  {
    id: "codex:gpt-6.3-astra",
    leg: "codex",
    label: "OpenAI Codex · GPT-6.3 Astra",
    quota: "codex",
    pickerLabel: "GPT-6.3 Astra",
  },
  {
    id: "codex:gpt-6.2-astra",
    leg: "codex",
    label: "OpenAI Codex · GPT-6.2 Astra",
    quota: "codex",
    pickerLabel: "GPT-6.2 Astra",
  },
  {
    id: "codex:gpt-6.2-sol",
    leg: "codex",
    label: "OpenAI Codex · GPT-6.2 Sol",
    quota: "codex",
    pickerLabel: "GPT-6.2 Sol",
  },
  {
    id: "codex:gpt-5.3-codex",
    leg: "codex",
    label: "OpenAI Codex · GPT-5.3 Codex",
    quota: "codex",
    pickerLabel: "GPT-5.3 Codex",
  },
];

const LEVELS = ["expensive", "balanced", "savings", "free"] as const;

export type Quota = {
  cursorLeft: number | null;
  /** The Cursor leg is not disconnected on Legs. False puts its rows at no quota; unset keeps them at their quota. */
  cursorOn?: boolean;
  groups: Record<string, number | null>;
  claudeOn: boolean;
  antiOn: boolean;
  /** The Grok Build command-line leg is ready (installed and signed in). */
  grokOn?: boolean;
  /** The Muse Code headless CLI leg is ready (installed and authenticated). */
  museOn?: boolean;
  /** The Codex command-line leg is ready (installed, and signed in or given an OpenAI-compatible key). */
  codexOn?: boolean;
  poolOn?: boolean;
  poolLeft?: number | null;
  poolModel?: string | null;
  poolModels?: string[];
  /** Installed local Ollama / HF GGUF tags (at $0/M on the frontier ladder). */
  ollamaModels?: string[];
  /** Feasible uninstalled local models with AA scores, shown on the Routing Ladder as downloadable. */
  ollamaAvailableModels?: string[];
  /** Installed local llama.cpp GGUF models (at $0/M on the frontier ladder). */
  llamacppModels?: Array<{ id: string; label: string }>;
  /** OpenRouter's retention setting, shown on its models in the picker. */
  poolPrivacy?: PoolPrivacy | undefined;
  /** Models on credit hold, with the minutes until each is tried again. */
  creditsOut?: Record<string, number>;
};

function leftOf(row: (typeof ROWS)[number], q: Quota): number {
  if (q.creditsOut?.[row.id] !== undefined) return 0;
  if (row.leg === "cursor") {
    if (q.cursorOn === false) return 0;
    return q.cursorLeft == null ? 100 : q.cursorLeft;
  }
  if (row.leg === "grok") return q.grokOn ? 100 : 0;
  if (row.leg === "muse") return q.museOn ? 100 : 0;
  if (row.leg === "codex") return q.codexOn ? 100 : 0;
  if (row.leg === "antigravity") {
    if (!q.antiOn) return 0;
    const named = q.groups[row.quota];
    if (named != null) return named;
    const want = row.quota.includes("claude") ? /claude|gpt/ : /gemini/;
    const hit = Object.entries(q.groups).find(([key]) => want.test(key));
    if (hit) return hit[1] ?? 0;
    return Object.keys(q.groups).length ? 0 : 100;
  }
  return q.claudeOn ? 100 : 0;
}

/** The ids of every ladder model that draws on one quota family, such as "ag-claudegpt". */
export function rowIdsForQuota(quota: string): string[] {
  return ROWS.filter((row) => row.quota === quota).map((row) => row.id);
}

/** The name a ladder model is shown under, or its id when the ladder does not list it. */
export function ladderLabel(id: string): string {
  return ROWS.find((row) => row.id === id)?.label ?? id;
}

export function ladderInventory(q: Quota): LadderModel[] {
  const base = ROWS.map((row) => {
    const held = q.creditsOut?.[row.id];
    const score = aaStaticScoreOf(row);
    return {
      ...row,
      level: tierForModel(row),
      ...(score === undefined ? {} : { score }),
      remainingPct: leftOf(row, q),
      ...(held === undefined ? {} : { heldMinutes: held }),
    };
  });
  if (q.poolOn) {
    base.push(
      ...buildPoolLadderModels({
        poolModels: q.poolModels,
        defaultModel: q.poolModel ?? (q.poolModels?.length ? undefined : "default"),
        remainingPct: q.poolLeft ?? 100,
        openRouterPrivacy: q.poolPrivacy,
        // poolModels is optional; the quota object always carries it when the pool is on.
      }),
    );
  }
  const seenOllama = new Set<string>();
  for (const rawTag of q.ollamaModels ?? []) {
    const tag = rawTag.trim();
    if (!tag) continue;
    const cat = findLocalCatalogEntry(tag);
    const id = tag.startsWith("ollama:") ? tag : `ollama:${tag}`;
    seenOllama.add(id.toLowerCase());
    const label = `Local · ${cat ? cat.label : tag.replace(/^hf\.co\/[^/]+\//i, "")}`;
    const held = q.creditsOut?.[id];
    const score = aaStaticScoreOf({ id, label });
    base.push({
      id,
      leg: "ollama",
      level: "free",
      label,
      quota: "ollama",
      ...(score === undefined ? {} : { score }),
      remainingPct: held !== undefined ? 0 : 100,
      ...(held === undefined ? {} : { heldMinutes: held }),
    });
  }
  for (const rawTag of q.ollamaAvailableModels ?? []) {
    const tag = rawTag.trim();
    if (!tag) continue;
    const id = tag.startsWith("ollama:") ? tag : `ollama:${tag}`;
    if (seenOllama.has(id.toLowerCase())) continue;
    seenOllama.add(id.toLowerCase());
    const cat = findLocalCatalogEntry(tag);
    const label = `Local · ${cat ? cat.label : tag.replace(/^hf\.co\/[^/]+\//i, "")}`;
    const score = aaStaticScoreOf({ id, label });
    base.push({
      id,
      leg: "ollama",
      level: "free",
      label,
      quota: "ollama",
      ...(score === undefined ? {} : { score }),
      remainingPct: 0,
    });
  }
  for (const entry of q.llamacppModels ?? []) {
    const rawId = entry.id.trim();
    if (!rawId) continue;
    const id = rawId.startsWith("llamacpp:") ? rawId : `llamacpp:${rawId}`;
    const label = entry.label.startsWith("Local") ? entry.label : `Local · ${entry.label}`;
    const held = q.creditsOut?.[id];
    const score = aaStaticScoreOf({ id, label });
    base.push({
      id,
      leg: "llamacpp",
      level: "free",
      label,
      quota: "llamacpp",
      ...(score === undefined ? {} : { score }),
      remainingPct: held !== undefined ? 0 : 100,
      ...(held === undefined ? {} : { heldMinutes: held }),
    });
  }
  return base;
}

export function findLadderModel(id: string, q: Quota): LadderModel {
  const inv = ladderInventory(q);
  const hit = inv.find((m) => m.id === id);
  if (hit) return hit;
  if (id.startsWith("llamacpp:")) {
    const raw = id.slice("llamacpp:".length);
    const label = `Local · ${raw}`;
    const score = aaStaticScoreOf({ id, label });
    return {
      id,
      leg: "llamacpp",
      level: "free",
      label,
      quota: "llamacpp",
      ...(score === undefined ? {} : { score }),
      remainingPct: 100,
    };
  }
  if (id.startsWith("ollama:")) {
    const tag = id.slice("ollama:".length);
    const cat = findLocalCatalogEntry(tag);
    return {
      id,
      leg: "ollama",
      level: "free",
      label: `Local · ${cat ? cat.label : tag}`,
      quota: "ollama",
      remainingPct: 100,
    };
  }
  if (id.startsWith("pool:")) {
    return {
      id,
      leg: "pool",
      level: tierForModel({ id, label: formatPoolLabel(id) }),
      label: formatPoolLabel(id),
      quota: "pool",
      remainingPct: q.poolOn ? (q.poolLeft ?? 100) : 0,
    };
  }
  return inv.find((m) => m.id === "grok-4.7:medium")!;
}

export function levelIndex(level: string): number {
  const i = LEVELS.indexOf(level as (typeof LEVELS)[number]);
  return i < 0 ? LEVELS.length - 1 : i;
}

/**
 * Execution leg preference for the same model:
 * 3 = dedicated native CLI (Claude Code for Claude, Antigravity for Gemini, Grok Build for Grok)
 * 2 = other native CLI leg (Antigravity for Claude/GPT, Cursor for Grok)
 * 1 = Venice / LiteLLM pool fallback
 */
export function legPriority(m: Pick<LadderModel, "id" | "leg">): number {
  if (m.leg === "llamacpp") return 0;
  if (m.leg === "pool") return 1;
  if (m.leg === "claude") return 3;
  if (m.leg === "antigravity" && (m.id.includes("gemini") || m.id === "ag:flash")) return 3;
  if (m.leg === "grok") return 3;
  if (m.leg === "muse") return 3;
  if (m.leg === "codex") return 3;
  return 2;
}

const EFFORT_LEVEL: Readonly<Record<string, LadderModel["level"]>> = {
  minimal: "savings",
  low: "savings",
  medium: "balanced",
  high: "balanced",
  xhigh: "expensive",
  max: "expensive",
};

/**
 * AA prices a model, not an effort, so the effort variants of one model share a tier and a score. Among such ties,
 * the effort that fits the requested tier wins: 0 for an exact fit, lower the further apart.
 */
function effortFit(m: LadderModel, level: string): number {
  const word = (m.effort ?? m.id.split(":").pop() ?? "").toLowerCase();
  const own = EFFORT_LEVEL[word];
  return own === undefined ? 0 : -Math.abs(levelIndex(own) - levelIndex(level));
}

/** The live AA score for a model, else its recency-aware local score, else the static one, else undefined. */
function scoreOf(m: LadderModel, aa?: AaScores): number | undefined {
  return aaScoreOf(m, aa) ?? m.localScore ?? m.score;
}

/**
 * A funded model that another funded model beats on AA while costing no more is not worth a try. The fallback leaves
 * it out, so no tokens go to the less efficient model. A model with no AA price or score is never left out.
 */
function dominated(m: LadderModel, funded: LadderModel[], aa?: AaScores): boolean {
  const price = aaPriceOf(m);
  const score = scoreOf(m, aa);
  if (price === undefined || score === undefined) return false;
  return funded.some((n) => {
    if (n.id === m.id) return false;
    const nPrice = aaPriceOf(n);
    const nScore = scoreOf(n, aa);
    if (nPrice === undefined || nScore === undefined) return false;
    return nScore >= score && nPrice <= price && (nScore > score || nPrice < price);
  });
}

/**
 * Funded models at this band, then the next cheaper model, then a richer one only if the band is empty.
 * Models a cheaper one beats on AA are left out (see dominated).
 * Order is Artificial Analysis score only (`aa`, the category ladder); a model the ladder does not list sorts
 * last. Leg priority and tokens left break ties, so the static `score` column never sets the order.
 */
export function fallbackOrder(level: string, q: Quota, aa?: AaScores): LadderModel[] {
  const start = levelIndex(level);
  const funded = ladderInventory(q).filter((m) => m.remainingPct > 0);
  // The live AA ladder when loaded, else the static AA score, so a tie is broken by AA and never by table order.
  const aaOf = (m: LadderModel) => scoreOf(m, aa) ?? -1;
  const byAa = (a: LadderModel, b: LadderModel) =>
    aaOf(b) - aaOf(a) ||
    effortFit(b, level) - effortFit(a, level) ||
    legPriority(b) - legPriority(a) ||
    b.remainingPct - a.remainingPct;
  const exact = funded.filter((m) => levelIndex(m.level) === start).sort(byAa);
  const cheaper = funded.filter((m) => levelIndex(m.level) > start).sort(byAa);
  const richer = funded
    .filter((m) => levelIndex(m.level) < start)
    .sort(
      (a, b) =>
        aaOf(a) - aaOf(b) || legPriority(b) - legPriority(a) || b.remainingPct - a.remainingPct,
    );
  // Keep AA-scored models (even in a cheaper band) ahead of unscored placeholders such as unpriced variants.
  const scoredExact = exact.filter((m) => scoreOf(m, aa) !== undefined);
  const unscoredExact = exact.filter((m) => scoreOf(m, aa) === undefined);
  const scoredCheaper = cheaper.filter((m) => scoreOf(m, aa) !== undefined);
  const unscoredCheaper = cheaper.filter((m) => scoreOf(m, aa) === undefined);
  return [...scoredExact, ...scoredCheaper, ...unscoredExact, ...unscoredCheaper, ...richer].filter(
    (m) => !dominated(m, funded, aa),
  );
}

/**
 * Best funded model for this band among the models `keep` allows. Same model on two programs follows
 * remaining tokens. When no allowed model has tokens left, the last allowed one comes back, with none.
 */
export function pickDownLadder(
  level: string,
  q: Quota,
  keep: (model: LadderModel) => boolean = () => true,
  aa?: AaScores,
): LadderModel {
  const inventory = ladderInventory(q);
  const allowed = inventory.filter(keep);
  return (
    fallbackOrder(level, q, aa).find(keep) ??
    allowed[allowed.length - 1] ??
    inventory[inventory.length - 1]!
  );
}
