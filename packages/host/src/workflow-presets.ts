/**
 * Built-in workflow presets inspired by `obra/superpowers` & `snarktank/ralph` (INSP-04 / INSP-19).
 */
export type WorkflowPreset = {
  id: string;
  label: string;
  steps: readonly string[];
  prompt: string;
};

export const WORKFLOW_PRESETS: Readonly<Record<string, WorkflowPreset>> = Object.freeze({
  "spec-tdd-review": {
    id: "spec-tdd-review",
    label: "Spec → Worktree → TDD → Review",
    steps: ["spec", "worktree", "failing-test", "implement", "verify", "review"],
    prompt:
      "Execute in order: (1) write a concise spec with acceptance criteria, (2) work in an isolated branch/worktree, (3) write a failing test reproducing the requirement, (4) implement the smallest clean patch, (5) run scoped tests + typecheck + lint, (6) review the diff for security, edge cases, and leftover debug logs.",
  },
  "ralph-loop": {
    id: "ralph-loop",
    label: "Fresh-Context Checklist Loop",
    steps: [
      "read-anchor",
      "pick-next-unchecked",
      "implement-one",
      "verify",
      "checkpoint",
      "commit",
    ],
    prompt:
      "Read BUILD_PLAN.md and docs/STATE.md first, pick the next single unchecked row, implement and test it with green gates, update the resume anchor in docs/STATE.md, commit atomically, and stop or proceed cleanly to the next unchecked row.",
  },
});

export function getWorkflowPreset(id: string): WorkflowPreset | null {
  return WORKFLOW_PRESETS[id.trim().toLowerCase()] ?? null;
}
