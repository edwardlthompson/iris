/**
 * Disk side of the spec gates (GAP-03). State lives in docs/specs/<slug>/spec.json, so the approvals are in git history.
 * An approved stage is also written as <stage>.md in the same folder. Approving the tasks stage appends one board row per
 * task to BUILD_PLAN.md, once: a row whose id is already on the board is skipped.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { resolveBuildPlanPath } from "./plan-mode.js";
import {
  approveStage,
  checkSpecInput,
  checkTasks,
  editSpec,
  isSpecSlug,
  newSpec,
  renderStage,
  SPEC_STAGES,
  specTaskId,
  tasksToBoardRows,
  type Spec,
  type SpecStage,
  type SpecTask,
} from "./spec-gates.js";

const STATE_FILE = "spec.json";
const LANE_END = "<!-- local-agent-lane:end -->";

export function specsRoot(root: string): string {
  return join(root, "docs", "specs");
}

/** The folder of one spec. The slug is checked first, so it cannot climb out of docs/specs. */
export function specFolder(root: string, slug: string): string {
  if (!isSpecSlug(slug)) throw new Error("A spec slug is lowercase letters, digits and dashes.");
  return join(specsRoot(root), slug);
}

function writeAtomic(file: string, text: string): void {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, file);
}

function isSpecShape(value: unknown): value is Spec {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.slug === "string" &&
    typeof v.title === "string" &&
    typeof v.requirements === "string" &&
    typeof v.design === "string" &&
    Array.isArray(v.tasks) &&
    typeof v.approved === "object" &&
    v.approved !== null
  );
}

export function loadSpec(root: string, slug: string): Spec | null {
  if (!isSpecSlug(slug)) return null;
  const file = join(specFolder(root, slug), STATE_FILE);
  if (!existsSync(file)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return isSpecShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSpec(root: string, spec: Spec): void {
  const folder = specFolder(root, spec.slug);
  mkdirSync(folder, { recursive: true });
  writeAtomic(join(folder, STATE_FILE), `${JSON.stringify(spec, null, 2)}\n`);
}

/** The slugs of every spec in the repo, sorted. Folders without a state file are left out. */
export function listSpecSlugs(root: string): string[] {
  const dir = specsRoot(root);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (e) => e.isDirectory() && isSpecSlug(e.name) && existsSync(join(dir, e.name, STATE_FILE)),
    )
    .map((e) => e.name)
    .sort();
}

export function createSpecOnDisk(
  root: string,
  input: { slug: string; title: string },
  now: number,
): { spec?: Spec; error?: string } {
  const problem = checkSpecInput(input);
  if (problem) return { error: problem };
  if (loadSpec(root, input.slug)) return { error: `A spec named ${input.slug} already exists.` };
  const spec = newSpec(input, now);
  saveSpec(root, spec);
  return { spec };
}

/**
 * Applies an edit and saves it. A stage whose approval the edit cleared loses its rendered file too, so the folder
 * never shows a stage the state does not approve.
 */
export function editSpecOnDisk(
  root: string,
  slug: string,
  patch: { requirements?: string; design?: string; tasks?: SpecTask[] },
  now: number,
): { spec?: Spec; error?: string } {
  const current = loadSpec(root, slug);
  if (!current) return { error: `No spec named ${slug}.` };
  const res = editSpec(current, patch, now);
  if (res.error) return { error: res.error };
  saveSpec(root, res.spec);
  for (const stage of SPEC_STAGES) {
    if (res.spec.approved[stage] === undefined)
      rmSync(join(specFolder(root, slug), `${stage}.md`), { force: true });
  }
  return { spec: res.spec };
}

/** Reads a task list from a phone message. Returns null when the shape is wrong, so the handler can say so. */
export function parseSpecTasks(value: unknown): SpecTask[] | null {
  if (!Array.isArray(value)) return null;
  const out: SpecTask[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const t = item as Record<string, unknown>;
    if (!Array.isArray(t.acceptance)) return null;
    out.push({
      title: String(t.title ?? ""),
      scope: String(t.scope ?? ""),
      acceptance: t.acceptance.map((a) => String(a)),
    });
  }
  return out;
}

/**
 * Appends one board row per task, before the local lane's end marker, or at the end when the board has no lane. A row
 * whose id is already on the board is skipped, so a second approval writes nothing twice.
 */
export function appendTasksToBoard(
  boardFile: string,
  spec: Spec,
): { added: number; skipped: number } {
  if (!existsSync(boardFile)) throw new Error("No BUILD_PLAN.md to add the tasks to.");
  const text = readFileSync(boardFile, "utf8");
  const rows = tasksToBoardRows(spec);
  const fresh = rows.filter((_, i) => !text.includes(`**${specTaskId(spec.slug, i + 1)}**`));
  if (fresh.length === 0) return { added: 0, skipped: rows.length };
  const block = fresh.join("\n");
  const at = text.indexOf(LANE_END);
  const next =
    at >= 0
      ? `${text.slice(0, at).replace(/\n*$/, "\n")}${block}\n${text.slice(at)}`
      : `${text.replace(/\n*$/, "\n")}\n${block}\n`;
  writeAtomic(boardFile, next);
  return { added: fresh.length, skipped: rows.length - fresh.length };
}

/**
 * Approves one stage in order. For the tasks stage the board rows are written first, so a failure there leaves the
 * approval unrecorded and the owner can retry.
 */
export function approveSpecOnDisk(
  root: string,
  slug: string,
  stage: SpecStage,
  now: number,
): { spec?: Spec; error?: string; written?: string[]; board?: { added: number; skipped: number } } {
  const current = loadSpec(root, slug);
  if (!current) return { error: `No spec named ${slug}.` };
  const res = approveStage(current, stage, now);
  if (res.error) return { error: res.error };
  const folder = specFolder(root, slug);
  const written: string[] = [];
  let board: { added: number; skipped: number } | undefined;
  if (stage === "tasks") {
    const tasksProblem = checkTasks(res.spec.tasks);
    if (tasksProblem) return { error: tasksProblem };
    try {
      board = appendTasksToBoard(resolveBuildPlanPath(root), res.spec);
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }
  mkdirSync(folder, { recursive: true });
  const fileName = `${stage}.md`;
  writeAtomic(join(folder, fileName), renderStage(res.spec, stage));
  written.push(join(folder, fileName));
  saveSpec(root, res.spec);
  return { spec: res.spec, written, ...(board ? { board } : {}) };
}
