/**
 * Structured `ask_user` & Turbo Autonomous Decider (#103).
 * Uses `SystemOneClient` (`needs_human` `noul` + `best_choice` `choice`) grounded in
 * `AGENT.md` and `docs/DECISIONS.md`, logs every autonomous decision to
 * `~/.iris/turbo-decisions.jsonl`, and supports 1-tap checkpoint overrule.
 */

import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { undoTurnToCheckpoint } from "./checkpoint.js";
import { SystemOneClient } from "./systemone.js";

export const NEEDS_HUMAN_THRESHOLD = 0.8;

export type TurboDecisionRecord = {
  id: string;
  at: string;
  repoRoot: string;
  turnId: string | null;
  question: string;
  choices: string[];
  chosen: string;
  confidence: number;
  needsHumanProb: number;
  model: string;
};

function decisionsLogPath(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "turbo-decisions.jsonl");
}

function loadRepoDecisionContext(repoRoot: string): string {
  const abs = resolve(repoRoot);
  const candidates = ["AGENT.md", "docs/DECISIONS.md", ".agent/DECISION_LOG.md"];
  const chunks: string[] = [];
  for (const rel of candidates) {
    const fp = join(abs, rel);
    if (!existsSync(fp)) continue;
    try {
      chunks.push(`--- ${rel} ---\n${readFileSync(fp, "utf8").slice(0, 1_200)}`);
    } catch {
      /* ignore */
    }
  }
  return chunks.join("\n\n").slice(0, 2_600) || "(no AGENT.md / DECISIONS.md found)";
}

const TRUE_EXTERNAL_BLOCKER_Q_RE =
  /\b(?:paste\s+your\s+(?:api\s+key|token|secret)|enter\s+(?:2fa|otp|mfa|captcha)|authorize\s+oauth\s+in\s+browser|charge\s+live\s+card|production\s+deploy\s+approval|drop\s+production\s+database)\b/i;

export async function decideUserQuestion(opts: {
  repoRoot: string;
  turnId?: string | null | undefined;
  question: string;
  choices: readonly string[];
  turbo: boolean;
  systemOne?: SystemOneClient | undefined;
  onAskOwner?: ((question: string, choices: string[]) => Promise<string>) | undefined;
}): Promise<{
  answeredBy: "turbo_decider" | "owner" | "default_fallback";
  chosen: string;
  resultText: string;
  record?: TurboDecisionRecord;
}> {
  const cleanChoices = opts.choices
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 6);
  const safeDefault =
    cleanChoices[cleanChoices.length - 1] ?? "Proceed with safe reversible default";

  if (!opts.turbo) {
    if (opts.onAskOwner) {
      const picked = await opts.onAskOwner(opts.question, cleanChoices);
      const valid = cleanChoices.includes(picked) ? picked : safeDefault;
      return { answeredBy: "owner", chosen: valid, resultText: `Owner answered: ${valid}` };
    }
    return {
      answeredBy: "default_fallback",
      chosen: safeDefault,
      resultText: `No interactive owner session active; selected safe default: "${safeDefault}".`,
    };
  }

  const client = opts.systemOne ?? new SystemOneClient();
  const repoContext = loadRepoDecisionContext(opts.repoRoot);
  const evalRes = await client.evaluate({
    state: `REPO_POLICY:\n${repoContext}\n\nAGENT_QUESTION:\n${opts.question}\n\nCHOICES:\n${cleanChoices.map((c, i) => `${i + 1}. ${c}`).join("\n")}`,
    questions: [
      {
        id: "needs_human",
        type: "noul",
        prompt:
          "Does this strictly require live human credentials (OAuth/2FA/CAPTCHA), real money charges, or an irreversible production action rather than an engineering choice?",
      },
      {
        id: "best_choice",
        type: "choice",
        prompt:
          "Select the best option aligned with REPO_POLICY (FOSS MIT, local-first, reversible, tested).",
        choices: cleanChoices,
      },
    ],
  });

  const needsHumanAns = evalRes.answers.needs_human;
  let needsHumanProb = needsHumanAns?.type === "noul" ? needsHumanAns.probability : 0.1;
  if (TRUE_EXTERNAL_BLOCKER_Q_RE.test(opts.question))
    needsHumanProb = Math.max(needsHumanProb, 0.92);

  const bestAns = evalRes.answers.best_choice;
  const chosen =
    bestAns?.type === "choice" && cleanChoices.includes(bestAns.value)
      ? bestAns.value
      : (cleanChoices[0] ?? safeDefault);
  const confidence = bestAns?.type === "choice" ? bestAns.confidence : 0.75;

  if (needsHumanProb >= NEEDS_HUMAN_THRESHOLD && opts.onAskOwner) {
    const picked = await opts.onAskOwner(opts.question, cleanChoices);
    const valid = cleanChoices.includes(picked) ? picked : safeDefault;
    return {
      answeredBy: "owner",
      chosen: valid,
      resultText: `Escalated true human gate (p=${needsHumanProb.toFixed(2)}); owner answered: ${valid}`,
    };
  }

  const record: TurboDecisionRecord = {
    id: `dec-${randomUUID().slice(0, 8)}`,
    at: new Date().toISOString(),
    repoRoot: resolve(opts.repoRoot),
    turnId: opts.turnId ?? null,
    question: opts.question,
    choices: cleanChoices,
    chosen,
    confidence,
    needsHumanProb,
    model: evalRes.model,
  };
  try {
    appendFileSync(decisionsLogPath(), `${JSON.stringify(record)}\n`, "utf8");
  } catch {
    /* ignore */
  }
  return {
    answeredBy: "turbo_decider",
    chosen,
    resultText: `Turbo Decider (${evalRes.model}, conf=${(confidence * 100).toFixed(0)}%) selected: "${chosen}". Proceed with this choice.`,
    record,
  };
}

export function readTurboDecisions(limit = 25): TurboDecisionRecord[] {
  const fp = decisionsLogPath();
  if (!existsSync(fp)) return [];
  try {
    return readFileSync(fp, "utf8")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as TurboDecisionRecord)
      .reverse();
  } catch {
    return [];
  }
}

export async function overruleTurboDecision(opts: {
  decisionId: string;
  newChoice: string;
  originalPrompt?: string | undefined;
}): Promise<{ ok: boolean; message: string; rerunPrompt?: string }> {
  const hit = readTurboDecisions(100).find((d) => d.id === opts.decisionId);
  if (!hit) return { ok: false, message: `Decision ${opts.decisionId} not found in audit log.` };
  if (hit.turnId)
    await undoTurnToCheckpoint(hit.repoRoot, hit.turnId).catch(() => ({ ok: false, message: "" }));
  const rerunPrompt = `${opts.originalPrompt ? opts.originalPrompt.trim() : "Re-run turn with overruled decision:"}\n\n[Owner Override for "${hit.question}": Use "${opts.newChoice}" instead of "${hit.chosen}".]`;
  return {
    ok: true,
    message: `Overruled ${hit.id} ("${hit.chosen}" -> "${opts.newChoice}")${hit.turnId ? " and restored turn base checkpoint" : ""}.`,
    rerunPrompt,
  };
}
