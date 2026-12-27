/**
 * Ledger audit report (S87-06): joins ledger rows against routines, schedules, and run records,
 * returning orphan routines, rows without routines, and claimed-but-unset fields separately.
 */
import type { IrisSchedule } from "./bots-schedules.js";
import type { LedgerRow } from "./ledger.js";
import type { Routine, RunRecord } from "./triggers/routines.js";

export type LedgerJoinedRow = {
  row: LedgerRow;
  routine: Routine | null;
  schedule: IrisSchedule | null;
  lastRun: RunRecord | null;
  issues: string[];
};

export type LedgerClaimedUnset = {
  ledgerId: string;
  assigneeBotId: string;
  fields: string[];
};

export type LedgerAuditReport = {
  joined: LedgerJoinedRow[];
  rowsWithoutRoutine: LedgerRow[];
  orphanRoutines: Routine[];
  orphanSchedules: IrisSchedule[];
  claimedButUnset: LedgerClaimedUnset[];
};

/** Join ledger rows against routines, schedules, and run records to surface drift. */
export function runLedgerAudit(input: {
  rows: readonly LedgerRow[];
  routines: readonly Routine[];
  schedules: readonly IrisSchedule[];
}): LedgerAuditReport {
  const routineById = new Map(input.routines.map((rt) => [rt.id, rt]));
  const scheduleByBot = new Map<string, IrisSchedule>();
  for (const s of input.schedules) {
    if (s.botId && !scheduleByBot.has(s.botId)) scheduleByBot.set(s.botId, s);
  }
  const linkedRoutineIds = new Set<string>();
  const joined: LedgerJoinedRow[] = [];
  const rowsWithoutRoutine: LedgerRow[] = [];
  const claimedButUnset: LedgerClaimedUnset[] = [];

  for (const row of input.rows) {
    const routine = row.routineId ? (routineById.get(row.routineId) ?? null) : null;
    if (routine) linkedRoutineIds.add(routine.id);
    const schedule = scheduleByBot.get(row.assigneeBotId) ?? null;
    const lastRun =
      routine && routine.runs.length > 0 ? routine.runs[routine.runs.length - 1]! : null;
    const issues: string[] = [];
    if (!routine) {
      rowsWithoutRoutine.push(row);
      issues.push(row.routineId ? `missing_routine:${row.routineId}` : "no_routine_linked");
    }
    const unset: string[] = [];
    if (row.status === "active" && !row.ownerApproved) unset.push("ownerApproved");
    if (row.status === "active" && !row.lastRunId && (!lastRun || lastRun.outcome !== "ran")) {
      unset.push("lastRunId");
    }
    if (!row.check.trim()) unset.push("check");
    if (row.routineId && !routine) unset.push("routineId");
    if (unset.length > 0) {
      claimedButUnset.push({ ledgerId: row.id, assigneeBotId: row.assigneeBotId, fields: unset });
    }
    joined.push({ row, routine, schedule, lastRun, issues });
  }

  const orphanRoutines = input.routines.filter((rt) => !linkedRoutineIds.has(rt.id));
  const rowBotIds = new Set(input.rows.map((r) => r.assigneeBotId));
  const orphanSchedules = input.schedules.filter((s) => s.botId && !rowBotIds.has(s.botId));

  return { joined, rowsWithoutRoutine, orphanRoutines, orphanSchedules, claimedButUnset };
}
