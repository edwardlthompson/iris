import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noteScheduleRunStarted, readBotThread } from "./bot-threads.js";

// A press of "Run now" leaves a line in the bot's thread at once, so the owner sees the run began before it ends.
describe("noteScheduleRunStarted", () => {
  let home: string;
  let savedHome: string | undefined;

  beforeEach(() => {
    savedHome = process.env.IRIS_HOME;
    home = mkdtempSync(join(tmpdir(), "iris-thread-"));
    process.env.IRIS_HOME = home;
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(home, { recursive: true, force: true });
  });

  it("appends a schedule line naming the task, at the given time", () => {
    const entry = noteScheduleRunStarted("bot-news", "News Bot daily scan", 1000);
    expect(entry).toMatchObject({
      role: "schedule",
      text: "Running News Bot daily scan now…",
      at: 1000,
    });
    const thread = readBotThread("bot-news");
    expect(thread).toHaveLength(1);
    expect(thread[0]?.text).toBe("Running News Bot daily scan now…");
  });

  it("keeps earlier entries and falls back to a generic name", () => {
    noteScheduleRunStarted("bot-news", "   ", 1);
    noteScheduleRunStarted("bot-news", "Second", 2);
    const thread = readBotThread("bot-news");
    expect(thread.map((t) => t.text)).toEqual([
      "Running Scheduled task now…",
      "Running Second now…",
    ]);
  });
});
