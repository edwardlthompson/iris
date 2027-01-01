import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import {
  botMemoryPath,
  compressMemoryByDecay,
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
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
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

  it("compresses old notes to keep facts, leaves recent notes whole, and respects the cap (S93-10)", () => {
    const now = Date.UTC(2026, 11, 27);
    const oldNote = `- [2026-10-01] Sure, let me summarize what happened today in detail. ${"This is filler prose without specifics. ".repeat(12)} Decided: port is 8080 and sha256 verified.`;
    const recentNote = "- [2026-12-26] Recent context stays intact verbatim with full prose.";
    const compressed = compressMemoryByDecay(`${oldNote}\n${recentNote}`, 320, now);
    expect(compressed.length).toBeLessThanOrEqual(320);
    expect(compressed).toContain("port is 8080");
    expect(compressed).not.toContain("filler prose");
    expect(compressed).toContain(recentNote);
  });

  it("keeps facts past char 6,000 when recording long replies instead of truncating blindly (S93-10)", () => {
    const prevHome = process.env.IRIS_HOME;
    const dir = mkdtempSync(tmpdir() + "/iris-mem-long-");
    process.env.IRIS_HOME = dir;
    try {
      const filler = "Sure, let me provide a very verbose explanation. ".repeat(140);
      const longReply = `${filler} Decided: pinned commit deadbeef and cap is $15.`;
      expect(longReply.length).toBeGreaterThan(6_000);
      recordBotTurnMemory("argus-long", { prompt: "audit", reply: longReply });
      expect(readBotMemory("argus-long")).toContain("pinned commit deadbeef");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
