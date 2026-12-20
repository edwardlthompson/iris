/**
 * Adversary-to-Playbook mistake memory (#102).
 * Persists deduped, high-signal guardrails caught by the Cross-Model Adversary
 * into `<repoRoot>/.iris/guardrails.md` (strictly capped at <= 15 bullet lines).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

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

export function readAdversaryGuardrails(repoRoot: string): string[] {
  const file = guardrailsPath(repoRoot);
  if (!existsSync(file)) return [];
  try {
    return readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith("- "))
      .slice(0, MAX_GUARDRAIL_LINES);
  } catch {
    return [];
  }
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
  if (cleaned.length < 12) return readAdversaryGuardrails(repoRoot);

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
