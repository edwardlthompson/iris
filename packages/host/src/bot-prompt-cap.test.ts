import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listBots, saveBot, saveSchedule, listSchedules } from "./bots-schedules.js";

// Rule R-06 (docs/IRIS_RULES.md): user text that is too long is refused with a message the owner can read. It is never
// cut short on save, because the saved file then differs from what the owner typed.

const savedHome = process.env.IRIS_HOME;
let home = "";

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-cap-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("bot instructions and schedule prompts are never cut silently", () => {
  it("refuses bot instructions over 4,000 characters and saves nothing", () => {
    expect(() => saveBot({ name: "Too long", systemPrompt: "x".repeat(4001) })).toThrow(/4,000/);
    expect(listBots().map((b) => b.name)).not.toContain("Too long");
  });

  it("saves bot instructions of exactly 4,000 characters in full", () => {
    const bot = saveBot({ name: "Exact", systemPrompt: "y".repeat(4000) });
    expect(bot.systemPrompt).toHaveLength(4000);
  });

  it("refuses a schedule prompt over 4,000 characters and saves nothing", () => {
    expect(() =>
      saveSchedule({ name: "Long run", cron: "0 9 * * *", prompt: "z".repeat(4001) }),
    ).toThrow(/4,000/);
    expect(listSchedules().map((s) => s.name)).not.toContain("Long run");
  });
});
