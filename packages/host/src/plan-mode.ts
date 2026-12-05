/**
 * Read-only Planning Mode helpers for the regular Iris chatbot:
 * prevents execution during brainstorming and appends approved steps to BUILD_PLAN.md.
 */
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PLAN_MODE_PREFIX = [
  "[IRIS PLANNING MODE — READ-ONLY BRAINSTORM]",
  "Do NOT edit files, do NOT create files, do NOT run shell commands or git commits, and do NOT execute code.",
  "Collaborate with the user to brainstorm architecture, tradeoffs, and edge cases.",
  "When proposing a plan, format the actionable implementation steps as a clean numbered list (1. ..., 2. ..., 3. ...) so the user can save them to BUILD_PLAN.md and execute them step by step later.",
  "---",
].join("\n");

export function wrapPlanPrompt(text: string): string {
  return `${PLAN_MODE_PREFIX}\n${text.trim()}`;
}

export function extractPlanSteps(text: string): string[] {
  const lines = String(text || "").split(/\r?\n/);
  const steps: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    const boxed = /^[-*]\s+\[\s?\]\s+(.+)$/.exec(line);
    const body = (numbered?.[1] || boxed?.[1] || "").replace(/\*\*/g, "").trim();
    if (body.length >= 4) steps.push(body);
  }
  return steps.slice(0, 30);
}

export function resolveBuildPlanPath(repoRoot: string): string {
  const rootFile = join(repoRoot, "BUILD_PLAN.md");
  if (existsSync(rootFile)) return rootFile;
  const docsFile = join(repoRoot, "docs", "BUILD_PLAN.md");
  if (existsSync(docsFile)) return docsFile;
  return rootFile;
}

export type PlanRouting = {
  preset?: string | undefined;
  model?: string | undefined;
  disabledTiers?: string[] | undefined;
};

/** One line that keeps the routing choice with the plan; empty when nothing was chosen. */
export function routingLine(routing?: PlanRouting): string {
  if (!routing) return "";
  const clean = (v: unknown): string =>
    String(v ?? "")
      .replace(/[\r\n|]/g, " ")
      .trim()
      .slice(0, 80);
  const parts: string[] = [];
  const mode = clean(routing.preset);
  const model = clean(routing.model);
  if (mode) parts.push(`mode ${mode}`);
  if (model) parts.push(`model ${model}`);
  const off = (Array.isArray(routing.disabledTiers) ? routing.disabledTiers : [])
    .map(clean)
    .filter(Boolean);
  if (off.length) parts.push(`tiers off ${off.join(", ")}`);
  return parts.length ? `Routing: ${parts.join(" · ")}` : "";
}

export function appendStepsToBuildPlan(
  repoRoot: string,
  title: string,
  steps: string[],
  routing?: PlanRouting,
): { file: string; count: number; title: string } {
  const cleanSteps = steps.map((s) => String(s || "").trim()).filter(Boolean);
  if (!cleanSteps.length) {
    throw new Error("No plan steps provided.");
  }
  const safeTitle =
    String(title || "Planned Feature")
      .trim()
      .slice(0, 120) || "Planned Feature";
  const file = resolveBuildPlanPath(repoRoot);
  const date = new Date().toISOString().slice(0, 10);
  const rows = cleanSteps
    .map((step, i) => `| P${i + 1} | ${step.replace(/\|/g, "/")} | [AGENT][LOCAL] | 🔲 |`)
    .join("\n");
  const routeLine = routingLine(routing);
  const block = [
    "",
    `## Plan: ${safeTitle} (${date})`,
    "",
    ...(routeLine ? [routeLine, ""] : []),
    "| ID | Task | Owner | Status |",
    "|----|------|-------|--------|",
    rows,
    "",
  ].join("\n");
  if (!existsSync(file)) {
    writeFileSync(file, `# BUILD_PLAN\n${block}`, "utf8");
  } else {
    appendFileSync(file, block, "utf8");
  }
  return { file, count: cleanSteps.length, title: safeTitle };
}
