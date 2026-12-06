import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendBotMemory, botMemoryPath, botMemoryPrompt, readBotMemory } from "./bot-memory.js";

describe("a chat bot's notes are kept in its own file", () => {
  let home = "";
  let savedHome: string | undefined;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "iris-bot-memory-"));
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(home, { recursive: true, force: true });
  });

  it("a saved note is dated and goes to that bot's file only", () => {
    expect(appendBotMemory("bot-tea", "Likes oolong")).toBe(
      "Saved to this bot's memory: Likes oolong",
    );
    expect(botMemoryPath("bot-tea")).toBe(join(home, "bot-memory", "bot-tea.md"));
    expect(readFileSync(botMemoryPath("bot-tea"), "utf8")).toMatch(
      /^- \[\d{4}-\d{2}-\d{2}\] Likes oolong\n$/,
    );
    expect(readBotMemory("bot-other")).toBe("");
  });

  it("an empty note is rejected and writes nothing", () => {
    expect(appendBotMemory("bot-tea", "   ")).toBe("Rejected: memory note cannot be empty.");
    expect(existsSync(botMemoryPath("bot-tea"))).toBe(false);
  });

  it("a bot id with path characters stays inside the bot-memory folder", () => {
    expect(dirname(botMemoryPath("../../escape"))).toBe(join(home, "bot-memory"));
    appendBotMemory("../../escape", "Stays put");
    expect(readdirSync(join(home, "bot-memory"))).toHaveLength(1);
  });

  it("the file keeps its newest 6000 characters, and the prompt reads at most the newest 4000", () => {
    for (let i = 0; i < 200; i += 1) {
      appendBotMemory("bot-long", `note ${String(i).padStart(3, "0")} ${"x".repeat(80)}`);
    }
    const stored = readFileSync(botMemoryPath("bot-long"), "utf8");
    expect(stored.length).toBeLessThanOrEqual(6001);
    expect(stored).toContain("note 199");
    expect(stored).not.toContain("note 000");
    const read = readBotMemory("bot-long");
    expect(read.length).toBeLessThanOrEqual(4000);
    expect(read).toContain("note 199");
    expect(read).not.toContain("note 000");
  });

  it("the prompt names save_memory, and shows only this bot's notes", () => {
    expect(botMemoryPrompt("bot-tea")).toContain("save_memory");
    appendBotMemory("bot-tea", "Prefers short answers");
    expect(botMemoryPrompt("bot-tea")).toContain("Prefers short answers");
    expect(botMemoryPrompt("bot-other")).not.toContain("Prefers short answers");
  });
});
