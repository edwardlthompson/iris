/**
 * Spec-driven planning gates (GAP-03). A spec has three stages, requirements, design and tasks. Each stage needs the
 * owner's approval before the next one counts, and editing a stage clears the approvals after it. Approved tasks become
 * BUILD_PLAN rows in the list form the board counts. This file decides and renders; spec-gates-io.ts reads and writes.
 */

export const SPEC_STAGES = ["requirements", "design", "tasks"] as const;
export type SpecStage = (typeof SPEC_STAGES)[number];

export type SpecTask = { title: string; scope: string; acceptance: string[] };

export type Spec = {
  slug: string;
  title: string;
  requirements: string;
  design: string;
  tasks: SpecTask[];
  /** When each stage was approved. A stage with no time is not approved yet. */
  approved: Partial<Record<SpecStage, number>>;
  createdAt: number;
  updatedAt: number;
};

export const MAX_TASKS = 30;
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const MAX_TEXT = 8000;
const MAX_ACCEPTANCE = 5;

/** True for a slug that is safe to use as a folder name: no dots, slashes or capitals. */
export function isSpecSlug(slug: string): boolean {
  return SLUG.test(slug);
}

/** The stable id of one task row on the board, so a second approval recognises the rows it already wrote. */
export function specTaskId(slug: string, n: number): string {
  return `SPEC-${slug}-${n}`;
}

/** Why a spec cannot be made, or null when it can. */
export function checkSpecInput(input: { slug: string; title: string }): string | null {
  if (!isSpecSlug(input.slug)) {
    return "A spec needs a slug of lowercase letters, digits and dashes, 60 characters at most.";
  }
  if (!input.title.trim() || input.title.length > 120)
    return "A spec needs a title of 1 to 120 characters.";
  return null;
}

export function newSpec(input: { slug: string; title: string }, now: number): Spec {
  const problem = checkSpecInput(input);
  if (problem) throw new Error(problem);
  return {
    slug: input.slug,
    title: input.title.trim(),
    requirements: "",
    design: "",
    tasks: [],
    approved: {},
    createdAt: now,
    updatedAt: now,
  };
}

/** Why a task list cannot be saved, or null. Each task needs a one-line title, a scope and checkable acceptance lines. */
export function checkTasks(tasks: SpecTask[]): string | null {
  if (tasks.length < 1 || tasks.length > MAX_TASKS) return `A spec has 1 to ${MAX_TASKS} tasks.`;
  for (const [i, task] of tasks.entries()) {
    const n = i + 1;
    if (!task.title.trim() || task.title.length > 160 || /[\r\n|]/.test(task.title)) {
      return `Task ${n} needs a one-line title of 160 characters at most.`;
    }
    if (!/^[\w./, -]{1,200}$/.test(task.scope.trim())) {
      return `Task ${n} needs a scope: folder or file paths, separated by commas.`;
    }
    const lines = task.acceptance;
    if (
      !lines.length ||
      lines.length > MAX_ACCEPTANCE ||
      lines.some((l) => !l.trim() || l.length > 200 || /[\r\n]/.test(l))
    ) {
      return `Task ${n} needs 1 to ${MAX_ACCEPTANCE} acceptance lines, each one checkable statement.`;
    }
  }
  return null;
}

/**
 * Edits the stages of a spec. Changing requirements clears the approvals of design and tasks; changing design clears the
 * approval of tasks. An edit that changes nothing keeps every approval.
 */
export function editSpec(
  spec: Spec,
  patch: { requirements?: string; design?: string; tasks?: SpecTask[] },
  now: number,
): { spec: Spec; error?: string } {
  const requirements = patch.requirements ?? spec.requirements;
  const design = patch.design ?? spec.design;
  const tasks = patch.tasks ?? spec.tasks;
  if (requirements.length > MAX_TEXT || design.length > MAX_TEXT) {
    return { spec, error: `A stage can be ${MAX_TEXT} characters at most.` };
  }
  if (patch.tasks) {
    const problem = checkTasks(patch.tasks);
    if (problem) return { spec, error: problem };
  }
  const approved = { ...spec.approved };
  if (requirements !== spec.requirements) {
    delete approved.requirements;
    delete approved.design;
    delete approved.tasks;
  } else if (design !== spec.design) {
    delete approved.design;
    delete approved.tasks;
  } else if (patch.tasks && JSON.stringify(patch.tasks) !== JSON.stringify(spec.tasks)) {
    delete approved.tasks;
  }
  return {
    spec: { ...spec, requirements, design, tasks, approved, updatedAt: now },
  };
}

/** The stage the owner must approve next, or null once all three are approved. */
export function nextStage(spec: Spec): SpecStage | null {
  return SPEC_STAGES.find((stage) => spec.approved[stage] === undefined) ?? null;
}

/** Approves the next stage. A stage out of order, or one with no content yet, is refused with the reason. */
export function approveStage(
  spec: Spec,
  stage: SpecStage,
  now: number,
): { spec: Spec; error?: string } {
  const next = nextStage(spec);
  if (next === null) return { spec, error: "Every stage is already approved." };
  if (next !== stage) return { spec, error: `Approve ${next} first, then ${stage}.` };
  const empty =
    stage === "requirements"
      ? !spec.requirements.trim()
      : stage === "design"
        ? !spec.design.trim()
        : spec.tasks.length === 0;
  if (empty) return { spec, error: `The ${stage} stage has no content yet.` };
  return { spec: { ...spec, approved: { ...spec.approved, [stage]: now }, updatedAt: now } };
}

/** The markdown for one stage, as it is written into docs/specs/<slug>/. */
export function renderStage(spec: Spec, stage: SpecStage): string {
  if (stage === "requirements")
    return `# Requirements: ${spec.title}\n\n${spec.requirements.trim()}\n`;
  if (stage === "design") return `# Design: ${spec.title}\n\n${spec.design.trim()}\n`;
  const items = spec.tasks.map(
    (task, i) =>
      `${i + 1}. ${task.title}\n   - Scope: ${task.scope.trim()}\n${task.acceptance.map((a) => `   - [ ] ${a}`).join("\n")}`,
  );
  return `# Tasks: ${spec.title}\n\n${items.join("\n")}\n`;
}

/**
 * The BUILD_PLAN rows for the approved tasks. Each row is a list item with an owner tag, the form the board counts. The
 * ids are stable, so a second approval does not duplicate rows.
 */
export function tasksToBoardRows(spec: Spec): string[] {
  return spec.tasks.map(
    (task, i) =>
      `- 🔲 [AGENT][LOCAL] [P2] **${specTaskId(spec.slug, i + 1)}** ${task.title}. Acceptance: ${task.acceptance.join("; ")}. — scope: ${task.scope.trim()}`,
  );
}
