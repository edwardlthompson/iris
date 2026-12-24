/**
 * Adversary-to-Playbook mistake memory (#102).
 * Persists deduped, high-signal guardrails caught by the Cross-Model Adversary
 * into `<repoRoot>/.iris/guardrails.md` (strictly capped at <= 15 bullet lines).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readStateFile } from "../state-file.js";

export const MAX_GUARDRAIL_LINES = 15;

function guardrailsPath(repoRoot: string): string {
  return join(resolve(repoRoot), ".iris", "guardrails.md");
}

function normalizeRuleKey(line: string): string {
  return line
    .toLowerCase()
    .replace(/^[-*•]\s*/, "")
    .replace(/\[r\d+\]\s*/gi, "")
    .replace(/[^a-z0-9/._-]+/g, " ")
    .trim()
    .slice(0, 80);
}

const CORRUPT_GUARDRAIL_RE =
  /scored\s+\d+%\s*\(<\d+%\s*threshold\)|\.iris\/guardrails\.md|lacks ground-truth implementation\/test proof in\s+\.(?:iris|cursor)\//i;

/** True when a line is a transient per-turn heuristic score or self-referential metadata citation. */
export function isCorruptedGuardrailLine(line: string): boolean {
  return CORRUPT_GUARDRAIL_RE.test(String(line || ""));
}

export function readAdversaryGuardrails(repoRoot: string): string[] {
  // Rule R-02: recordAdversaryLesson writes these lines back, so an unreadable file is kept aside, never read as empty.
  return readStateFile(guardrailsPath(repoRoot), [] as string[], (text) =>
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith("- ") && !isCorruptedGuardrailLine(l))
      .slice(0, MAX_GUARDRAIL_LINES),
  );
}

export function formatGuardrailsPromptBlock(repoRoot: string): string {
  const lines = readAdversaryGuardrails(repoRoot);
  if (lines.length === 0) return "";
  return `<repo_guardrails>\nLearned guardrails from prior verified reviews:\n${lines.join("\n")}\n</repo_guardrails>`;
}

export function recordAdversaryLesson(repoRoot: string, rawLesson: string): string[] {
  const cleaned = String(rawLesson || "")
    .replace(/\s+/g, " ")
    .replace(/^[-*•]\s*/, "")
    .trim()
    .slice(0, 200);
  if (cleaned.length < 12 || isCorruptedGuardrailLine(cleaned)) {
    return readAdversaryGuardrails(repoRoot);
  }

  const bullet = `- ${cleaned}`;
  const key = normalizeRuleKey(bullet);
  const existing = readAdversaryGuardrails(repoRoot);
  const filtered = existing.filter((l) => normalizeRuleKey(l) !== key);
  const next = [...filtered, bullet].slice(-MAX_GUARDRAIL_LINES);

  try {
    const file = guardrailsPath(repoRoot);
    mkdirSync(join(resolve(repoRoot), ".iris"), { recursive: true });
    const header = "# Iris Learned Guardrails (auto-maintained, max 15 lines)\n";
    writeFileSync(file, `${header}${next.join("\n")}\n`, "utf8");
  } catch {
    /* ignore read-only workspace */
  }
  return next;
}
