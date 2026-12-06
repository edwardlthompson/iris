import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runRoutineTurn } from "./production.js";
import type { Routine } from "./routines.js";

async function withHome<T>(fn: () => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "iris-production-"));
  const before = process.env.IRIS_HOME;
  process.env.IRIS_HOME = dir;
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = before;
  }
}

describe("runRoutineTurn", () => {
  it("refuses to run a routine whose bot is gone, and starts no turn", async () => {
    await withHome(async () => {
      const routine: Routine = {
        id: "r1",
        botId: "gone",
        name: "Orphan",
        trigger: { kind: "schedule", cron: "* * * * *" },
        prompt: "Say hi",
        enabled: true,
        createdAt: 0,
        runs: [],
      };
      await expect(runRoutineTurn(routine, "context")).resolves.toEqual({
        ok: false,
        text: "The bot for this routine no longer exists.",
      });
    });
  });
});
