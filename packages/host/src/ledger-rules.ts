/**
 * Pure delegation ledger invariants (S87-04):
 * overlap check, verify-before-active (with Turbo PM bypass), cascade delete, and approval narrowing.
 */
import { needsPhoneApproval, type ApprovalLevel, type ToolKind } from "./approval-ladder.js";
import {
  deleteLedgerRow,
  type LedgerApproval,
  type LedgerRow,
  type LedgerToolKind,
} from "./ledger.js";
import type { Routine } from "./triggers/routines.js";

const APPROVAL_RANK: Record<ApprovalLevel, number> = {
  ultra: 0,
  ask: 1,
  auto: 2,
  turbo: 3,
};

const LEDGER_KIND_TO_TOOL_KIND: Record<LedgerToolKind, ToolKind> = {
  read: "read",
  search: "search",
  write: "edit",
  shell: "execute",
  browser: "fetch",
  peer: "other",
  ledger: "other",
};

const normalizeTrigger = (trigger: string): string =>
  trigger.trim().replace(/\s+/g, " ").toLowerCase();

/** Find another non-done row with the same assignee and trigger. */
export function findLedgerOverlap(
  candidate: Pick<LedgerRow, "id" | "assigneeBotId" | "trigger">,
  existing: readonly LedgerRow[],
): LedgerRow | null {
  const trig = normalizeTrigger(candidate.trigger);
  return (
    existing.find(
      (r) =>
        r.id !== candidate.id &&
        r.status !== "done" &&
        r.assigneeBotId === candidate.assigneeBotId &&
        normalizeTrigger(r.trigger) === trig,
    ) ?? null
  );
}

/** Check whether a row's tool kinds and approval strictly narrow (never widen) the worker's level. */
export function checkApprovalNarrowing(
  row: Pick<LedgerRow, "allowedToolKinds" | "approval">,
  workerApproval: ApprovalLevel,
): string | null {
  const rowRank = APPROVAL_RANK[row.approval as LedgerApproval];
  const workerRank = APPROVAL_RANK[workerApproval];
  if (rowRank > workerRank) {
    return `Row approval "${row.approval}" widens worker approval "${workerApproval}".`;
  }
  const disallowed = row.allowedToolKinds.filter((kind) =>
    needsPhoneApproval(workerApproval, LEDGER_KIND_TO_TOOL_KIND[kind]),
  );
  if (disallowed.length > 0) {
    return `allowedToolKinds [${disallowed.join(", ")}] exceeds worker approval "${workerApproval}".`;
  }
  return null;
}

export type ValidateLedgerOpts = {
  existingRows: readonly LedgerRow[];
  routines: readonly Pick<Routine, "id" | "runs">[];
  workerApproval: ApprovalLevel;
  pmApproval?: ApprovalLevel | undefined;
};

/** Validate overlap, narrowing, and verify-before-active rules. Returns error message or null. */
export function validateLedgerTransition(row: LedgerRow, opts: ValidateLedgerOpts): string | null {
  if (
    !row.assigneeBotId.trim() ||
    !row.brief.trim() ||
    row.allowedToolKinds.length === 0 ||
    !row.trigger.trim()
  ) {
    return "Ledger row requires assignee, brief, allowedToolKinds, approval, and trigger (columns 1–5).";
  }
  const narrowingErr = checkApprovalNarrowing(row, opts.workerApproval);
  if (narrowingErr) return narrowingErr;

  const overlap = findLedgerOverlap(row, opts.existingRows);
  if (overlap) {
    return `Overlap: bot "${row.assigneeBotId}" already has row "${overlap.id}" on trigger "${row.trigger}".`;
  }

  if (row.status === "active" && opts.pmApproval !== "turbo") {
    if (!row.routineId) {
      return "Cannot activate row without an existing routineId (unless PM approval is turbo).";
    }
    const routine = opts.routines.find((r) => r.id === row.routineId);
    if (!routine) {
      return `Cannot activate row: routine "${row.routineId}" does not exist.`;
    }
    const hasSuccess = Boolean(row.lastRunId) || routine.runs.some((run) => run.outcome === "ran");
    if (!hasSuccess) {
      return `Cannot activate row: routine "${row.routineId}" has no successful run yet.`;
    }
  }
  return null;
}

/** Delete a ledger row and cascade-delete its linked routine when present. */
export function deleteLedgerRowWithCascade(
  id: string,
  deps: {
    filePath?: string | undefined;
    deleteRoutine: (routineId: string) => boolean;
  },
): { removed: LedgerRow | null; deletedRoutineId: string | null } {
  const removed = deleteLedgerRow(id, deps.filePath);
  if (!removed) return { removed: null, deletedRoutineId: null };
  if (removed.routineId) {
    deps.deleteRoutine(removed.routineId);
    return { removed, deletedRoutineId: removed.routineId };
  }
  return { removed, deletedRoutineId: null };
}

/** Returns proposed/paused/active rows whose `dependsOn` prerequisites are all `done` (`beads`, INSP-17). */
export function readyLedgerRows(rows: readonly LedgerRow[]): LedgerRow[] {
  const doneIds = new Set(rows.filter((r) => r.status === "done").map((r) => r.id));
  return rows.filter(
    (r) => r.status !== "done" && (r.dependsOn ?? []).every((depId) => doneIds.has(depId)),
  );
}

/** Detects dependency cycles in ledger rows before dispatching tasks (INSP-17). */
export function hasLedgerCycle(rows: readonly LedgerRow[]): boolean {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const dfs = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dep of byId.get(id)?.dependsOn ?? []) {
      if (byId.has(dep) && dfs(dep)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  return rows.some((r) => dfs(r.id));
}
