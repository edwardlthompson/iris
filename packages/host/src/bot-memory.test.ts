import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import {
  botMemoryPath,
  formatBotConversationHistory,
  readBotMemory,
  recordBotTurnMemory,
} from "./bot-memory.js";

describe("bot-memory extensive history & per-bot memory", () => {
  it("records completed turns into the bot's persistent memory file", () => {
    const prevHome = process.env.IRIS_HOME;
    const dir = mkdtempSync(tmpdir() + "/iris-mem-");
    process.env.IRIS_HOME = dir;
    try {
      recordBotTurnMemory("argus-report", {
        prompt: "Run daily scan",
        reply: "Suggested next actions: 1. Review 7 Dependabot alerts.",
        model: "claude-haiku-5-5",
      });
      const mem = readBotMemory("argus-report");
      expect(mem).toContain("Run daily scan");
      expect(mem).toContain("Review 7 Dependabot alerts");
      expect(readFileSync(botMemoryPath("argus-report"), "utf8")).toContain("claude-haiku-5-5");
    } finally {
      process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("formats prior thread history and strips only the duplicate current prompt", () => {
    const out = formatBotConversationHistory(
      [
        { role: "schedule", text: "Suggested next actions:\n1. Review alerts." },
        { role: "user", text: "Do the Suggested next actions" },
      ],
      "Do the Suggested next actions",
    );
    expect(out).toContain("[Bot (Scheduled)]");
    expect(out).toContain("Suggested next actions");
    expect(out).not.toContain("[User]\nDo the Suggested next actions");
  });
});
