import { describe, expect, it } from "vitest";
import type { LedgerRow } from "./ledger.js";
import {
  formatLedgerPromptBlock,
  LEDGER_PROMPT_MAX_CHARS,
  LEDGER_PROMPT_MAX_ROWS,
} from "./pool-context.js";

function row(n: number, overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: `ldg_${n}`,
    assigneeBotId: `bot_${n}`,
    brief: `Brief number ${n}`,
    allowedToolKinds: ["read"],
    approval: "ask",
    trigger: "0 7 * * *",
    tz: "UTC",
    doneWhen: "Done",
    check: "",
    notify: "change",
    interrupt: "badge",
    endsAt: null,
    reviewEvery: null,
    status: "active",
    routineId: `rt_${n}`,
    lastRunId: "run_1",
    ownerApproved: true,
    createdAt: n * 1000,
    ...overrides,
  };
}

describe("formatLedgerPromptBlock (S87-07)", () => {
  it("keeps the 8 newest active rows and drops the 9th and non-active rows", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => row(i + 1)),
      row(99, { status: "paused" }),
      row(100, { status: "proposed" }),
    ];
    const block = formatLedgerPromptBlock(rows);
    const lines = block.split("\n").slice(1);
    expect(lines).toHaveLength(LEDGER_PROMPT_MAX_ROWS);
    expect(lines[0]).toContain("bot_10");
    expect(lines[7]).toContain("bot_3");
    expect(block).not.toContain("[bot_2]");
    expect(block).not.toContain("[bot_1]");
    expect(block).not.toContain("[bot_99]");
    expect(block).not.toContain("[bot_100]");
  });

  it("caps output strictly at 1,200 characters", () => {
    const longRows = Array.from({ length: 8 }, (_, i) =>
      row(i + 1, { brief: "x".repeat(380) }),
    );
    const block = formatLedgerPromptBlock(longRows);
    expect(block.length).toBeLessThanOrEqual(LEDGER_PROMPT_MAX_CHARS);
    expect(block).toContain("bot_8");
    expect(block).not.toContain("bot_1");
  });

  it("returns empty string when there are no active rows", () => {
    expect(formatLedgerPromptBlock([row(1, { status: "proposed" })])).toBe("");
  });
});
