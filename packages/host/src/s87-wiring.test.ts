import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listBots, saveBot } from "./bots-schedules.js";
import { appendFeedEvent } from "./feed/feed-log.js";
import { feedPage } from "./feed/feed-read.js";
import { listLedgerRows, saveLedgerRow } from "./ledger.js";
import { deleteLedgerRowWithCascade, validateLedgerTransition } from "./ledger-rules.js";

const origIrisHome = process.env.IRIS_HOME;
let tempDir = "";

function useTempIrisHome(): string {
  tempDir = mkdtempSync(join(tmpdir(), "iris-s87-wire-"));
  process.env.IRIS_HOME = tempDir;
  return tempDir;
}

afterEach(() => {
  if (origIrisHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = origIrisHome;
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = "";
  }
});

describe("S87–S89 host persistence and wiring", () => {
  it("defaults openui to true (opt-out) and persists explicit flags on partial save", () => {
    useTempIrisHome();
    const defaultBot = saveBot({
      name: "Default Bot",
      systemPrompt: "Answer clearly.",
    });
    expect(defaultBot.openui).toBe(true);

    const optedOut = saveBot({
      name: "Plain Bot",
      systemPrompt: "Markdown only.",
      openui: false,
    });
    expect(optedOut.openui).toBe(false);
    const optedOutUpdated = saveBot({
      id: optedOut.id,
      name: "Plain Bot Renamed",
      systemPrompt: "Markdown only.",
    });
    expect(optedOutUpdated.openui).toBe(false);

    const saved = saveBot({
      name: "PM Bot",
      systemPrompt: "Coordinate work.",
      isOrchestrator: true,
      openui: true,
    });
    expect(saved.isOrchestrator).toBe(true);
    expect(saved.openui).toBe(true);

    // Partial update omits both flags; saved values must survive.
    const updated = saveBot({
      id: saved.id,
      name: "PM Bot Renamed",
      systemPrompt: "Coordinate work.",
    });
    expect(updated.isOrchestrator).toBe(true);
    expect(updated.openui).toBe(true);
    expect(listBots().find((b) => b.id === saved.id)?.openui).toBe(true);
  });

  it("pages appended feed events newest-first and enforces ledger keep/delete rules", () => {
    useTempIrisHome();
    appendFeedEvent({
      kind: "code.turn_end",
      actor: "Continuum Calendar",
      actorKind: "bot",
      summary: "First event",
      ts: 1000,
    });
    appendFeedEvent({
      kind: "bot.turn_end",
      actor: "News Bot",
      actorKind: "bot",
      summary: "Second event",
      ts: 2000,
    });
    const page = feedPage({ limit: 10 });
    expect(page.items.length).toBe(2);
    expect(page.items[0]?.summary).toBe("Second event");

    const row = saveLedgerRow({
      id: "led_test_1",
      assigneeBotId: "bot_1",
      brief: "Daily brief",
      allowedToolKinds: ["read"],
      approval: "ask",
      trigger: "0 7 * * *",
      tz: "UTC",
      doneWhen: "Posted",
      status: "proposed",
      ownerApproved: false,
      createdAt: 1000,
    });
    const err = validateLedgerTransition(
      { ...row, status: "active", ownerApproved: true },
      { existingRows: [row], routines: [], workerApproval: "ask", pmApproval: "ask" },
    );
    expect(err).toMatch(/routineId/i);

    let deletedRoutineId = "";
    deleteLedgerRowWithCascade(row.id, {
      deleteRoutine: (id) => {
        deletedRoutineId = id;
        return true;
      },
    });
    expect(listLedgerRows()).toHaveLength(0);
    expect(deletedRoutineId).toBe("");
  });
});
