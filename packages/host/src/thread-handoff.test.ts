import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHAT_LOG_KEEP_LINES, rememberTurn, splitChatLog, tidyReply } from "./thread-handoff.js";
import { claudeFailureText } from "./claude-failure.js";

describe("splitChatLog", () => {
  it("keeps the newest 300 rows and archives the rest", () => {
    const rows = Array.from({ length: 320 }, (_, i) => `{"n":${i}}`).join("\n");
    const { kept, archived } = splitChatLog(rows);
    expect(CHAT_LOG_KEEP_LINES).toBe(300);
    expect(kept).toHaveLength(300);
    expect(kept[0]).toBe('{"n":20}');
    expect(archived).toHaveLength(20);
    expect(archived[0]).toBe('{"n":0}');
  });

  it("leaves a short log alone", () => {
    expect(splitChatLog('{"a":1}\n{"a":2}\n')).toEqual({
      kept: ['{"a":1}', '{"a":2}'],
      archived: [],
    });
  });
});

describe("claudeFailureText", () => {
  it("names the reason and says the prompt was not re-run elsewhere", () => {
    const text = claudeFailureText("Claude Code stopped (error:error_max_turns)");
    expect(text).toContain("error:error_max_turns");
    expect(text).toContain("not re-run on another leg");
  });
});

describe("rememberTurn ordering", () => {
  it("stamps the prompt with the turn start so it sorts before its reply", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-handoff-"));
    const before = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const startedAt = Date.now() - 60_000;
      rememberTurn("claude", "audit the repo", "Audit is done.", { startedAt });
      const rows = readFileSync(join(dir, "chat-log.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { role: string; ts: number });
      const prompt = rows.find((r) => r.role === "user")!;
      const reply = rows.find((r) => r.role === "assistant")!;
      expect(prompt.ts).toBe(startedAt);
      expect(reply.ts).toBeGreaterThan(prompt.ts);
    } finally {
      process.env.IRIS_HOME = before;
    }
  });
});

describe("reply formatting", () => {
  it("keeps paragraphs, lists and code, and drops only the noise", () => {
    const raw = "## Result\r\n\r\n\r\n\r\n- one  \r\n- two\r\n\r\n```ts\r\nconst a = 1;\r\n```\r\n";
    expect(tidyReply(raw)).toBe("## Result\n\n- one\n- two\n\n```ts\nconst a = 1;\n```");
  });

  it("still removes a pairing code", () => {
    expect(tidyReply("Open it.\n\nPairing code: 123456\nDone.")).toBe("Open it.\n\nDone.");
  });

  it("stores the reply with its line breaks, so the chat can show paragraphs", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-handoff-"));
    const before = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      rememberTurn("claude", "explain", "First part.\n\nSecond part:\n- a\n- b");
      const rows = readFileSync(join(dir, "chat-log.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { role: string; text: string });
      expect(rows.find((r) => r.role === "assistant")!.text).toBe(
        "First part.\n\nSecond part:\n- a\n- b",
      );
    } finally {
      if (before === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = before;
    }
  });
});
