import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listBots, saveBot } from "./bots-schedules.js";

/**
 * A bot's skills are chosen on the phone and must survive a save. They are read back on the next run.
 */
let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-bot-skills-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("bot skills persist through saveBot", () => {
  it("stores the chosen skills and reads them back from bots.json", () => {
    const bot = saveBot({
      name: "Brief",
      systemPrompt: "Brief.",
      skills: ["repo-map", "csv-export"],
    });
    expect(bot.skills).toEqual(["repo-map", "csv-export"]);
    expect(listBots().find((b) => b.id === bot.id)?.skills).toEqual(["repo-map", "csv-export"]);
  });

  it("keeps the saved skills when a later save sends none", () => {
    const first = saveBot({ name: "Brief", systemPrompt: "Brief.", skills: ["repo-map"] });
    const again = saveBot({ id: first.id, name: "Brief", systemPrompt: "Brief, updated." });
    expect(again.skills).toEqual(["repo-map"]);
  });

  it("clears the skills when a save sends an empty list", () => {
    const first = saveBot({ name: "Brief", systemPrompt: "Brief.", skills: ["repo-map"] });
    const cleared = saveBot({ id: first.id, name: "Brief", systemPrompt: "Brief.", skills: [] });
    expect(cleared.skills).toEqual([]);
  });

  it("drops anything that is not a non-empty string and removes duplicates", () => {
    const bot = saveBot({
      name: "Brief",
      systemPrompt: "Brief.",
      skills: ["  repo-map ", "repo-map", "", 42, null, "csv-export"] as unknown as string[],
    });
    expect(bot.skills).toEqual(["repo-map", "csv-export"]);
  });

  it("treats a non-array skills value as an empty list", () => {
    const bot = saveBot({
      name: "Brief",
      systemPrompt: "Brief.",
      skills: "repo-map" as unknown as string[],
    });
    expect(bot.skills).toEqual([]);
  });
});
