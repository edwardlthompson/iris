/**
 * Read-only Planning Mode helpers for the regular Iris chatbot:
 * prevents execution during brainstorming and appends approved steps to BUILD_PLAN.md.
 */
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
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
  // Rows are list items with an owner tag, the form the board counts (STR-03). A table row is not counted.
  const slug =
    safeTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "plan";
  const rows = cleanSteps
    .map(
      (step, i) =>
        `- 🔲 [AGENT][LOCAL] [P2] **PLAN-${date}-${slug}-${i + 1}** ${step.replace(/[\r\n|]+/g, " ").trim()}`,
    )
    .join("\n");
  const routeLine = routingLine(routing);
  const block = [
    "",
    `## Plan: ${safeTitle} (${date})`,
    "",
    ...(routeLine ? [routeLine, ""] : []),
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

/**
 * Change-proposal folders (STR-03): docs/changes/<slug>/ holds proposal.md and tasks.md,
 * the OpenSpec layout without its tooling. A folder is never overwritten, and the listing
 * reads only real folders (a symlink is skipped).
 */
export const CHANGES_DIR = join("docs", "changes");
const SLUG_MAX = 40;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FIELD_CAP = 2000;
const TASK_CAP = 500;
const LIST_CAP = 200;

/** A URL-safe folder name from a title. Throws when nothing usable is left. */
export function changeSlug(title: string): string {
  const slug = String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
  if (!slug || !SLUG_RE.test(slug)) {
    throw new Error("A change needs a title with at least one letter or digit.");
  }
  return slug;
}

export type ChangeProposalInput = {
  title: string;
  why?: string | undefined;
  changes?: string | undefined;
  impact?: string | undefined;
  steps: string[];
};

export type ChangeProposalSummary = { slug: string; tasksTotal: number; tasksDone: number };

function textField(value: string | undefined, placeholder: string): string {
  const text = String(value ?? "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, FIELD_CAP);
  return text || placeholder;
}

/** Counts checkbox task lines in a tasks.md body: "- [ ] text" and "- [x] text". */
export function countTasks(markdown: string): { total: number; done: number } {
  let total = 0;
  let done = 0;
  for (const raw of String(markdown || "").split(/\r?\n/)) {
    const match = /^\s*[-*]\s+\[( |x|X)\]\s+\S/.exec(raw);
    if (!match) continue;
    total += 1;
    if (match[1] !== " ") done += 1;
  }
  return { total, done };
}

/** Writes docs/changes/<slug>/proposal.md and tasks.md. Refuses to overwrite an existing folder. */
export function createChangeProposal(
  repoRoot: string,
  input: ChangeProposalInput,
  now: Date = new Date(),
): { dir: string; slug: string; files: string[] } {
  const slug = changeSlug(input.title);
  const steps = (Array.isArray(input.steps) ? input.steps : [])
    .map((s) =>
      String(s || "")
        .replace(/[\r\n]+/g, " ")
        .trim()
        .slice(0, TASK_CAP),
    )
    .filter(Boolean);
  if (!steps.length) {
    throw new Error("A change proposal needs at least one task.");
  }
  const dir = join(repoRoot, CHANGES_DIR, slug);
  if (existsSync(dir)) {
    throw new Error(`A change proposal named ${slug} already exists.`);
  }
  mkdirSync(dir, { recursive: true });
  const heading = String(input.title)
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 120);
  const date = now.toISOString().slice(0, 10);
  const proposal = [
    `# ${heading}`,
    "",
    `Opened ${date}.`,
    "",
    "## Why",
    "",
    textField(input.why, "(Write why this change is needed.)"),
    "",
    "## What changes",
    "",
    textField(input.changes, "(List the behaviour or files that change.)"),
    "",
    "## Impact",
    "",
    textField(input.impact, "(Say what else this touches, and what is not changed.)"),
    "",
  ].join("\n");
  const tasks = [`# Tasks: ${slug}`, "", ...steps.map((s) => `- [ ] ${s}`), ""].join("\n");
  const proposalFile = join(dir, "proposal.md");
  const tasksFile = join(dir, "tasks.md");
  writeFileSync(proposalFile, proposal, { encoding: "utf8", flag: "wx" });
  writeFileSync(tasksFile, tasks, { encoding: "utf8", flag: "wx" });
  return { dir, slug, files: [proposalFile, tasksFile] };
}

/** Lists the change folders that have a proposal.md, with task counts. Skips anything else. */
export function listChangeProposals(repoRoot: string): ChangeProposalSummary[] {
  const root = join(repoRoot, CHANGES_DIR);
  if (!existsSync(root)) return [];
  const out: ChangeProposalSummary[] = [];
  for (const name of readdirSync(root).sort()) {
    if (out.length >= LIST_CAP) break;
    if (name.length > SLUG_MAX || !SLUG_RE.test(name)) continue;
    const dir = join(root, name);
    if (!lstatSync(dir).isDirectory()) continue;
    if (!existsSync(join(dir, "proposal.md"))) continue;
    const tasksFile = join(dir, "tasks.md");
    const body = existsSync(tasksFile) ? readFileSync(tasksFile, "utf8") : "";
    const { total, done } = countTasks(body);
    out.push({ slug: name, tasksTotal: total, tasksDone: done });
  }
  return out;
}
