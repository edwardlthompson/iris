import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { botToolKind } from "./approval-ladder.js";
import { newBotCallBudget } from "./bot-peers.js";
import { saveBot } from "./bots-schedules.js";
import { LEDGER_TOOLS } from "./bot-tool-defs.js";
import { listLedgerRows } from "./ledger.js";
import { execLedgerTool } from "./pool-tools.js";
import { addRunRecord, listRoutines, saveTickResults } from "./triggers/routines.js";

describe("ledger PM tools and approval kinds (S87-05)", () => {
  let dir = "";
  let prev: string | undefined;

  beforeEach(() => {
    prev = process.env.IRIS_HOME;
    dir = mkdtempSync(join(tmpdir(), "iris-ledger-tools-"));
    process.env.IRIS_HOME = dir;
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prev;
    rmSync(dir, { recursive: true, force: true });
  });

  it("defines all six ledger tools with approval kinds", () => {
    const names = LEDGER_TOOLS.map((t) => t.function.name);
    expect(names).toEqual([
      "ledger_list",
      "ledger_audit",
      "ledger_save",
      "delegate_run",
      "delegate_now",
      "review_worker",
    ]);
    expect(botToolKind("ledger_list")).toBe("read");
    expect(botToolKind("ledger_audit")).toBe("read");
    expect(botToolKind("ledger_save")).toBe("edit");
    expect(botToolKind("delegate_run")).toBe("edit");
    expect(botToolKind("delegate_now")).toBe("other");
    expect(botToolKind("review_worker")).toBe("read");
  });

  it("delegate_run creates a proposed ledger row and a disabled routine", async () => {
    const worker = saveBot({ name: "Scout", systemPrompt: "Check CI", approval: "auto" });
    const raw = await execLedgerTool("delegate_run", {
      assigneeBotId: worker.id,
      brief: "Check daily CI failures",
      allowedToolKinds: ["read", "search"],
      approval: "ask",
      trigger: "0 7 * * *",
      tz: "America/New_York",
      doneWhen: "Summary posted",
    });
    const out = JSON.parse(raw);
    expect(out.ok).toBe(true);
    expect(out.row.status).toBe("proposed");
    expect(out.routine.enabled).toBe(false);
    expect(out.row.routineId).toBe(out.routine.id);
    expect(listLedgerRows()).toHaveLength(1);
    expect(listRoutines()).toHaveLength(1);
  });

  it("refuses PM attempting to activate a row directly via ledger_save", async () => {
    const worker = saveBot({ name: "Scout", systemPrompt: "Check CI", approval: "auto" });
    const raw = await execLedgerTool("ledger_save", {
      row: {
        id: "ldg_act",
        assigneeBotId: worker.id,
        brief: "Check CI",
        allowedToolKinds: ["read"],
        approval: "ask",
        trigger: "0 8 * * *",
        doneWhen: "Done",
        status: "active",
      },
    });
    const out = JSON.parse(raw);
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/PM cannot activate/i);
    expect(listLedgerRows()).toHaveLength(0);
  });

  it("delegate_now respects the 4-ask cap from bot-peers", async () => {
    const pm = saveBot({ name: "PM", systemPrompt: "Coordinate" });
    const worker = saveBot({ name: "Scout", systemPrompt: "Answer" });
    const budget = newBotCallBudget();
    const askPeer = vi.fn(async () => "ok");

    for (let i = 0; i < 4; i += 1) {
      const res = JSON.parse(
        await execLedgerTool(
          "delegate_now",
          { bot: worker.id, message: `ask ${i}` },
          { callerBotId: pm.id, chain: [pm.id], budget, askPeer },
        ),
      );
      expect(res.ok).toBe(true);
    }
    const fifth = JSON.parse(
      await execLedgerTool(
        "delegate_now",
        { bot: worker.id, message: "ask 5" },
        { callerBotId: pm.id, chain: [pm.id], budget, askPeer },
      ),
    );
    expect(fifth.ok).toBe(false);
    expect(fifth.error).toMatch(/already asked 4 bots/i);
    expect(askPeer).toHaveBeenCalledTimes(4);
  });

  it("review_worker spends tokens only on failing runs", async () => {
    const worker = saveBot({ name: "Scout", systemPrompt: "Check CI", approval: "auto" });
    const created = JSON.parse(
      await execLedgerTool("delegate_run", {
        assigneeBotId: worker.id,
        brief: "Check CI",
        allowedToolKinds: ["read"],
        approval: "ask",
        trigger: "0 9 * * *",
        doneWhen: "Done",
      }),
    );
    const reviewRun = vi.fn(async () => "Investigate timeout");
    saveTickResults([
      addRunRecord(listRoutines()[0]!, {
        at: 1,
        trigger: "manual",
        outcome: "ran",
        detail: "green",
      }),
    ]);
    const passRes = JSON.parse(
      await execLedgerTool("review_worker", { ledgerId: created.row.id }, { reviewRun }),
    );
    expect(passRes.status).toBe("skipped_passing");
    expect(reviewRun).not.toHaveBeenCalled();

    saveTickResults([
      addRunRecord(listRoutines()[0]!, {
        at: 2,
        trigger: "manual",
        outcome: "error",
        detail: "boom",
      }),
    ]);
    const failRes = JSON.parse(
      await execLedgerTool("review_worker", { ledgerId: created.row.id }, { reviewRun }),
    );
    expect(failRes.status).toBe("reviewed_failure");
    expect(reviewRun).toHaveBeenCalledTimes(1);
  });
});
