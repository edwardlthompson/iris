import { classifyPromptForAA } from "../benchmark-ladder.js";
import type {
  SystemOneAnswer,
  SystemOneQuestion,
  SystemOneRequest,
  SystemOneResponse,
} from "./systemone-types.js";

export type PoolDecisionEvaluator = (args: {
  state: string;
  questions: readonly SystemOneQuestion[];
}) => Promise<{ model: string; rawJson: string; costUsd?: number } | null>;

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5);

const clamp100 = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 50);

function scorePromptHeuristic(state: string, prompt: string): number {
  const lower = `${state}\n${prompt}`.toLowerCase();
  let score = 35;
  if (
    /\b(architecture|refactor|distributed|supervisor|security|concurrency|race|migration|compiler|multi-file)\b/.test(
      lower,
    )
  ) {
    score += 32;
  }
  if (/\b(test|verify|schema|typecheck|edge case|regression)\b/.test(lower)) score += 14;
  if (state.length > 1200) score += 12;
  if (/\b(typo|rename|hello|what time|one-line|comment)\b/.test(lower)) score -= 22;
  return clamp100(score);
}

function noulHeuristic(state: string, prompt: string): number {
  const s = state.toLowerCase();
  const p = prompt.toLowerCase();
  // Check progress/stall BEFORE `edit` substring so prompts mentioning "failing edits" don't hit is_edit_prompt (0.18).
  if (p.includes("making_progress") || p.includes("forward progress")) {
    const zeroEditsStalled =
      /modified files so far:\s*0\b/.test(s) &&
      /consecutive read-only steps:\s*(?:[6-9]|\d{2})\b/.test(s);
    const repeatFail = /\b(repeated error|consecutive fail|stalled)\b/.test(s);
    return zeroEditsStalled || repeatFail ? 0.2 : 0.85;
  }
  if (p.includes("edit") || p.includes("modify")) {
    return /\b(fix|add|implement|edit|update|create|refactor|remove|delete|write|wire|restore|upgrade)\b/.test(
      s,
    )
      ? 0.86
      : 0.18;
  }
  if (p.includes("deep_reasoning") || p.includes("deep reasoning")) {
    return /\b(root cause|why|race|deadlock|architecture|subtle|adversar|calibrat|prove|invariant)\b/.test(
      s,
    )
      ? 0.78
      : 0.25;
  }
  if (p.includes("needs_human") || p.includes("human")) {
    const realGate =
      /\b(scan qr|enter 2fa|two-factor code|complete oauth in browser|solve captcha|enter credit card|approve production deploy|paste api key)\b/.test(
        s,
      );
    return realGate ? 0.92 : 0.08;
  }
  if (p.includes("unrequested_deletion")) {
    return /\bdeleted_unrequested:\s*[1-9]/.test(s) ? 0.95 : 0.05;
  }
  if (p.includes("premature_stop")) {
    return /\b(todo|remaining work|next steps:|not yet implemented|left as an exercise)\b/.test(s)
      ? 0.85
      : 0.1;
  }
  const scrubbedEvidence = s
    .replace(/(?:failures|errors)\s*=\s*"0"/g, "zero_err")
    .replace(/\b(?:0|no)\s+(?:fail(?:ures?|ed)?|errors?)\b/g, "zero_err");
  return /\b(pass|passed|ok|verified|present|met|complete|build successful)\b/.test(
    scrubbedEvidence,
  ) && !/\b(fail(?:ed|ure)?|broken|blank)\b/.test(scrubbedEvidence)
    ? 0.88
    : 0.42;
}

function choiceHeuristic(
  state: string,
  choices: readonly string[],
): { value: string; confidence: number } {
  if (!choices.length) return { value: "", confidence: 0 };
  if (choices.includes("aa_coding_agent") && choices.includes("aa_knowledge")) {
    const hasEditVerb =
      /\b(fix|add|implement|edit|update|create|refactor|remove|delete|write|wire|patch|configure|rename|audit\s+and\s+fix|wrap|build)\b/i.test(
        state,
      );
    const isPureQuestion =
      /^\s*(?:what|why|how|when|explain|compare|summarize|translate|list|give|prove)\b/i.test(
        state,
      ) && !hasEditVerb;
    if (isPureQuestion) return { value: "aa_knowledge", confidence: 0.82 };
    const aa = classifyPromptForAA(state).category;
    if (choices.includes(aa)) return { value: aa, confidence: 0.8 };
  }
  const lower = state.toLowerCase();
  let best = choices[0]!;
  let bestHits = -1;
  let secondHits = -1;
  for (const c of choices) {
    const tokens = c
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);
    const hits = tokens.reduce((acc, tok) => acc + (lower.includes(tok) ? 1 : 0), 0);
    if (hits > bestHits) {
      secondHits = bestHits;
      bestHits = hits;
      best = c;
    } else if (hits > secondHits) {
      secondHits = hits;
    }
  }
  const margin = Math.max(0, bestHits - Math.max(0, secondHits));
  const confidence = bestHits <= 0 ? 0.52 : clamp01(0.62 + margin * 0.14);
  return { value: best, confidence };
}

export function applyBoxPresenceInvariant(
  answers: Record<string, SystemOneAnswer>,
  questions: readonly SystemOneQuestion[],
): void {
  for (const q of questions) {
    if (q.type !== "box") continue;
    const paired = answers[q.pairedNoulId];
    const prob = paired?.type === "noul" ? paired.probability : 0;
    const cur = answers[q.id];
    if (prob < 0.7 || !cur || cur.type !== "box" || !cur.bounds) {
      answers[q.id] = { id: q.id, type: "box", present: false, bounds: null };
    }
  }
}

/** 100% offline/FOSS deterministic System One evaluator used when neither JEV nor a pool evaluator is reachable. */
export function evaluateSystemOneDeterministic(
  req: SystemOneRequest,
  startedAt = Date.now(),
): SystemOneResponse {
  const answers: Record<string, SystemOneAnswer> = {};
  for (const q of req.questions) {
    if (q.type === "choice") {
      const picked = choiceHeuristic(req.state, q.choices);
      answers[q.id] = {
        id: q.id,
        type: "choice",
        value: picked.value,
        confidence: picked.confidence,
      };
    } else if (q.type === "score") {
      answers[q.id] = {
        id: q.id,
        type: "score",
        value: scorePromptHeuristic(req.state, q.prompt),
        confidence: 0.68,
      };
    } else if (q.type === "noul") {
      const probability = noulHeuristic(req.state, `${q.id} ${q.prompt}`);
      answers[q.id] = { id: q.id, type: "noul", probability, value: probability >= 0.5 };
    } else {
      answers[q.id] = { id: q.id, type: "box", present: false, bounds: null };
    }
  }
  applyBoxPresenceInvariant(answers, req.questions);
  return {
    source: "deterministic",
    model: "iris-deterministic-s1",
    answers,
    latencyMs: Math.max(0, Date.now() - startedAt),
    costUsd: 0,
  };
}
