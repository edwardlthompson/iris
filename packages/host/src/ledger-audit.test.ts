import { describe, expect, it } from "vitest";
import type { IrisSchedule } from "./bots-schedules.js";
import type { LedgerRow } from "./ledger.js";
import { runLedgerAudit } from "./ledger-audit.js";
import type { Routine } from "./triggers/routines.js";

function row(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: "ldg_1",
    assigneeBotId: "bot_a",
    brief: "Daily check",
    allowedToolKinds: ["read"],
    approval: "ask",
    trigger: "0 7 * * *",
    tz: "UTC",
    doneWhen: "Summary posted",
    check: "",
    notify: "change",
    interrupt: "badge",
    endsAt: null,
    reviewEvery: null,
    status: "active",
    routineId: null,
    lastRunId: null,
    ownerApproved: false,
    createdAt: 1,
    ...overrides,
  };
}

function routine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: "rt_1",
    botId: "bot_a",
    name: "Check",
    trigger: { kind: "schedule", cron: "0 7 * * *" },
    prompt: "Check",
    enabled: true,
    createdAt: 1,
    runs: [],
    ...overrides,
  };
}

describe("ledger-audit (S87-06)", () => {
  it("reports orphan routines, rows with no routine, and claimed-but-unset fields separately", () => {
    const orphanRt = routine({ id: "rt_orphan", botId: "bot_z" });
    const linkedRt = routine({
      id: "rt_ok",
      runs: [{ at: 10, trigger: "schedule", outcome: "ran", detail: "ok" }],
    });
    const sched: IrisSchedule = {
      id: "sch_1",
      name: "Daily",
      cron: "0 7 * * *",
      prompt: "Go",
      botId: "bot_a",
      mode: "chat",
      notifyOn: "change",
      enabled: true,
    };
    const report = runLedgerAudit({
      rows: [
        row({ id: "ldg_ok", routineId: "rt_ok", ownerApproved: true, check: "ci_green" }),
        row({ id: "ldg_no_rt", routineId: null }),
      ],
      routines: [linkedRt, orphanRt],
      schedules: [sched],
    });

    expect(report.orphanRoutines.map((r) => r.id)).toEqual(["rt_orphan"]);
    expect(report.rowsWithoutRoutine.map((r) => r.id)).toEqual(["ldg_no_rt"]);
    expect(report.joined.find((j) => j.row.id === "ldg_ok")?.schedule?.id).toBe("sch_1");
    expect(report.claimedButUnset).toEqual([
      {
        ledgerId: "ldg_no_rt",
        assigneeBotId: "bot_a",
        fields: ["ownerApproved", "lastRunId", "check"],
      },
    ]);
  });
});
