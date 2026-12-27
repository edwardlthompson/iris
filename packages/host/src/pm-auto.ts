/**
 * Stage 1 automatic Project Manager classifier.
 * Decides whether a Coding chat prompt warrants `pmMode` (delegation + `LEDGER_TOOLS`)
 * without burning an extra LLM call or adding overhead to everyday single-task prompts.
 */
import type { Stage1Result } from "@iris/router";

export type PmModeChoice = "auto" | "on" | "off";

export type PmAutoDecision = {
  enabled: boolean;
  reason: string;
};

const EXPLICIT_PM_RE =
  /\b(?:project manager|orchestrat(?:e|or|ion)|team ledger|assign workers?|spin up workers?|delegate (?:this|these|tasks?|work)|use (?:the )?pm|spawn subagents?)\b/i;

const RECURRING_OWNER_RE =
  /\b(?:every\s+(?:morning|day|night|week|hour|monday|friday)|daily|weekly|hourly|recurring|ongoing)\b[\s\S]{0,80}\b(?:watch|patrol|check|monitor|report|audit|sync|track|review|notify)\b/i;

const MULTI_SCOPE_RE =
  /\b(?:across\s+(?:all|multiple|both|every|several|the\s+(?:apps?|repos?|packages?|platforms?))|desktop\s+and\s+(?:android|mobile|phone)|end[\s-]to[\s-]end|multi[\s-]repo|multiple\s+repos?|entire\s+(?:app|repo|codebase|monorepo)|full\s+(?:overhaul|redesign|migration|rewrite|audit)|all\s+open\s+(?:items|gaps|bugs|tasks)|grand[\s-]scale|game[\s-]changing)\b/i;

const ACTION_VERB_RE =
  /\b(?:build|wire|implement|refactor|overhaul|audit|migrate|fix|add|sync|test|ship|rewrite|redesign|create|replace|upgrade|convert|release)\b/i;

const SIMPLE_ONLY_RE =
  /^\s*(?:fix\s+(?:the\s+)?typo|rename|explain|what\s+(?:is|does|did|why)|why\s+(?:is|does|did)|how\s+(?:do|does|to)|rebuild|restart|commit|push|status|show\s+me)\b/i;

const KNOWN_APPS = ["iris", "aetherfeed", "continuum", "argus"];

/** Normalize incoming client `pmMode` values (accepts legacy booleans and `"auto"|"on"|"off"`). */
export function normalizePmModeChoice(raw: boolean | string | undefined): PmModeChoice {
  if (raw === true || raw === "on") return "on";
  if (raw === false || raw === "off") return "off";
  return "auto";
}

/** Decide whether Stage 1 should automatically activate Project Manager mode for a Coding chat prompt. */
export function shouldAutoEnablePm(opts: {
  text: string;
  stage1?: Stage1Result | null | undefined;
  difficulty?: number | undefined;
  triageTier?: string | undefined;
  repoFileCount?: number | undefined;
}): PmAutoDecision {
  const text = String(opts.text ?? "").trim();
  if (!text) return { enabled: false, reason: "empty prompt" };

  if (EXPLICIT_PM_RE.test(text)) {
    return { enabled: true, reason: "prompt explicitly asked for PM/delegation" };
  }
  if (RECURRING_OWNER_RE.test(text)) {
    return { enabled: true, reason: "recurring ownership fits proposed ledger workers" };
  }

  const lower = text.toLowerCase();
  const namedApps = KNOWN_APPS.filter((name) => new RegExp(`\\b${name}\\b`, "i").test(lower));
  const hasAction = ACTION_VERB_RE.test(text);
  const wordCount = text.split(/\s+/).length;
  const stageScore = opts.stage1?.score ?? 0;

  if (namedApps.length >= 2 && hasAction) {
    return {
      enabled: true,
      reason: `cross-app request (${namedApps.join(", ")})`,
    };
  }
  if (MULTI_SCOPE_RE.test(text) && hasAction) {
    return { enabled: true, reason: "multi-module / cross-platform scope" };
  }
  if (SIMPLE_ONLY_RE.test(text) && wordCount < 30 && stageScore < 5) {
    return { enabled: false, reason: "simple focused request" };
  }

  const highComplexity =
    (opts.difficulty ?? 0) >= 5 ||
    opts.triageTier === "expensive" ||
    stageScore >= 6 ||
    ((opts.difficulty ?? 0) >= 4 && (opts.repoFileCount ?? 0) >= 6);

  if (highComplexity && hasAction && wordCount >= 18) {
    return {
      enabled: true,
      reason: `high-complexity multi-step task (score ${stageScore}, ${wordCount} words)`,
    };
  }

  return { enabled: false, reason: "direct coding chat fits best" };
}
