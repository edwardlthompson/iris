import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listLedgerRows, saveLedgerRow, type LedgerRow } from "./ledger.js";
import {
  checkApprovalNarrowing,
  deleteLedgerRowWithCascade,
  findLedgerOverlap,
  validateLedgerTransition,
} from "./ledger-rules.js";

function makeRow(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: "ldg_1",
    assigneeBotId: "bot_a",
    brief: "Daily triage",
    allowedToolKinds: ["read", "search"],
    approval: "ask",
    trigger: "0 7 * * *",
    tz: "UTC",
    doneWhen: "Summary posted",
    check: "",
    notify: "change",
    interrupt: "badge",
    endsAt: null,
    reviewEvery: null,
    status: "proposed",
    routineId: null,
    lastRunId: null,
    ownerApproved: false,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe("ledger-rules (S87-04)", () => {
  let dir = "";
  let prev: string | undefined;

  beforeEach(() => {
    prev = process.env.IRIS_HOME;
    dir = mkdtempSync(join(tmpdir(), "iris-ledger-rules-"));
    process.env.IRIS_HOME = dir;
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prev;
    rmSync(dir, { recursive: true, force: true });
  });

  it("detects overlap on assignee plus normalized trigger (ignoring done rows)", () => {
    const existing = [makeRow({ id: "ldg_existing", trigger: "0 7  * * *" })];
    expect(findLedgerOverlap(makeRow({ id: "ldg_new" }), existing)?.id).toBe("ldg_existing");
    expect(
      findLedgerOverlap(makeRow({ id: "ldg_new", assigneeBotId: "bot_b" }), existing),
    ).toBeNull();
    expect(
      findLedgerOverlap(makeRow({ id: "ldg_new" }), [makeRow({ id: "ldg_done", status: "done" })]),
    ).toBeNull();
  });

  it("enforces verify-before-active unless PM approval is turbo", () => {
    const noRoutine = makeRow({ status: "active", routineId: null });
    expect(
      validateLedgerTransition(noRoutine, {
        existingRows: [],
        routines: [],
        workerApproval: "ask",
        pmApproval: "ask",
      }),
    ).toMatch(/routineId/i);

    const noSuccess = makeRow({ status: "active", routineId: "rt_1" });
    expect(
      validateLedgerTransition(noSuccess, {
        existingRows: [],
        routines: [
          { id: "rt_1", runs: [{ at: 1, trigger: "manual", outcome: "error", detail: "boom" }] },
        ],
        workerApproval: "ask",
        pmApproval: "auto",
      }),
    ).toMatch(/no successful run/i);

    expect(
      validateLedgerTransition(noSuccess, {
        existingRows: [],
        routines: [
          { id: "rt_1", runs: [{ at: 1, trigger: "manual", outcome: "ran", detail: "ok" }] },
        ],
        workerApproval: "ask",
        pmApproval: "ask",
      }),
    ).toBeNull();

    // Turbo PM bypasses routine/run requirement
    expect(
      validateLedgerTransition(noRoutine, {
        existingRows: [],
        routines: [],
        workerApproval: "ask",
        pmApproval: "turbo",
      }),
    ).toBeNull();
  });

  it("refuses tool kinds or approvals that widen the worker level", () => {
    expect(checkApprovalNarrowing(makeRow({ allowedToolKinds: ["write"] }), "ask")).toMatch(
      /exceeds/,
    );
    expect(checkApprovalNarrowing(makeRow({ allowedToolKinds: ["shell"] }), "auto")).toMatch(
      /exceeds/,
    );
    expect(checkApprovalNarrowing(makeRow({ approval: "auto" }), "ask")).toMatch(/widens/);
    expect(
      checkApprovalNarrowing(makeRow({ allowedToolKinds: ["read"], approval: "ultra" }), "ask"),
    ).toBeNull();
  });

  it("cascades delete to the linked routine", () => {
    saveLedgerRow(makeRow({ id: "ldg_del", routineId: "rt_9" }));
    const deleteRoutine = vi.fn(() => true);
    const out = deleteLedgerRowWithCascade("ldg_del", { deleteRoutine });
    expect(out.removed?.id).toBe("ldg_del");
    expect(out.deletedRoutineId).toBe("rt_9");
    expect(deleteRoutine).toHaveBeenCalledWith("rt_9");
    expect(listLedgerRows()).toEqual([]);
  });
});
