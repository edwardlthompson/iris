import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { botMonthlySpendFromLedger, checkBotSpendCap } from "./budget-guard.js";
import { recordCostEntry } from "./cost-ledger.js";

describe("budget-guard per-bot spend cap (S87-01)", () => {
  let dir = "";
  let ledgerPath = "";
  const now = new Date("2026-12-26T12:00:00");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-budget-guard-"));
    ledgerPath = join(dir, "cost-ledger.jsonl");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("allows turns when monthlyCapUsd is null regardless of ledger spend", () => {
    recordCostEntry(
      { ts: now.getTime(), kind: "bot", targetId: "b1", targetLabel: "Scout", costUsd: 99 },
      ledgerPath,
    );
    const res = checkBotSpendCap({ id: "b1", name: "Scout", monthlyCapUsd: null }, now, ledgerPath);
    expect(res.allowed).toBe(true);
    expect(res.capUsd).toBeNull();
    expect(res.spentUsd).toBe(99);
  });

  it("allows one cent under cap and refuses with a settled reply at cap", () => {
    recordCostEntry(
      { ts: now.getTime(), kind: "bot", targetId: "b1", targetLabel: "Scout", costUsd: 1.99 },
      ledgerPath,
    );
    // Ignore prior month and other bots
    recordCostEntry(
      {
        ts: new Date("2026-11-30T12:00:00").getTime(),
        kind: "bot",
        targetId: "b1",
        targetLabel: "Scout",
        costUsd: 10,
      },
      ledgerPath,
    );
    recordCostEntry(
      { ts: now.getTime(), kind: "bot", targetId: "b2", targetLabel: "Other", costUsd: 10 },
      ledgerPath,
    );

    expect(botMonthlySpendFromLedger("b1", now, ledgerPath)).toBe(1.99);
    const under = checkBotSpendCap({ id: "b1", name: "Scout", monthlyCapUsd: 2 }, now, ledgerPath);
    expect(under.allowed).toBe(true);
    expect(under.remainingUsd).toBe(0.01);

    recordCostEntry(
      { ts: now.getTime(), kind: "bot", targetId: "b1", targetLabel: "Scout", costUsd: 0.01 },
      ledgerPath,
    );
    const atCap = checkBotSpendCap({ id: "b1", name: "Scout", monthlyCapUsd: 2 }, now, ledgerPath);
    expect(atCap.allowed).toBe(false);
    if (!atCap.allowed) {
      expect(atCap.reason).toContain("$2.00");
      expect(atCap.reply).toMatch(/held by budget/i);
    }
  });
});
