import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteLedgerRow,
  ledgerFilePath,
  LedgerRowSchema,
  listLedgerRows,
  saveLedgerRow,
  type LedgerRowInput,
} from "./ledger.js";

function validRow(overrides: Partial<LedgerRowInput> = {}): LedgerRowInput {
  return {
    id: "ldg_1",
    assigneeBotId: "bot_scout",
    brief: "Check daily CI failures and post a summary.",
    allowedToolKinds: ["read", "search"],
    approval: "ask",
    trigger: "0 7 * * *",
    tz: "America/New_York",
    doneWhen: "Summary posted with failing job links.",
    check: "ci_green",
    notify: "change",
    interrupt: "badge",
    endsAt: null,
    reviewEvery: "weekly",
    status: "proposed",
    routineId: null,
    lastRunId: null,
    ownerApproved: false,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe("ledger schema and atomic store (S87-03)", () => {
  let dir = "";
  let prev: string | undefined;

  beforeEach(() => {
    prev = process.env.IRIS_HOME;
    dir = mkdtempSync(join(tmpdir(), "iris-ledger-"));
    process.env.IRIS_HOME = dir;
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prev;
    rmSync(dir, { recursive: true, force: true });
  });

  it("round-trips valid rows under IRIS_HOME/ledger/rows.json", () => {
    expect(ledgerFilePath()).toBe(join(dir, "ledger", "rows.json"));
    expect(listLedgerRows()).toEqual([]);

    const saved = saveLedgerRow(validRow());
    expect(saved.id).toBe("ldg_1");
    expect(listLedgerRows()).toEqual([saved]);
    expect(JSON.parse(readFileSync(ledgerFilePath(), "utf8"))).toHaveLength(1);

    const updated = saveLedgerRow(validRow({ status: "paused", ownerApproved: true }));
    expect(listLedgerRows()).toEqual([updated]);

    const removed = deleteLedgerRow("ldg_1");
    expect(removed?.id).toBe("ldg_1");
    expect(listLedgerRows()).toEqual([]);
    expect(deleteLedgerRow("ldg_missing")).toBeNull();
  });

  it("refuses bad enums", () => {
    expect(LedgerRowSchema.safeParse({ ...validRow(), status: "bogus" }).success).toBe(false);
    expect(LedgerRowSchema.safeParse({ ...validRow(), approval: "yolo" }).success).toBe(false);
    expect(LedgerRowSchema.safeParse({ ...validRow(), notify: "spam" }).success).toBe(false);
    expect(LedgerRowSchema.safeParse({ ...validRow(), allowedToolKinds: ["rm_rf"] }).success).toBe(
      false,
    );
  });

  it("refuses a 401-char brief and accepts a 400-char brief", () => {
    expect(LedgerRowSchema.safeParse(validRow({ brief: "x".repeat(400) })).success).toBe(true);
    expect(LedgerRowSchema.safeParse(validRow({ brief: "x".repeat(401) })).success).toBe(false);
    expect(() => saveLedgerRow(validRow({ brief: "y".repeat(401) }))).toThrow();
  });
});
