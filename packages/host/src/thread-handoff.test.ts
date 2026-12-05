import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CHAT_LOG_KEEP_LINES,
  clipMiddle,
  forgetChatMemory,
  handoffPreface,
  rememberTurn,
  rememberUserPrompt,
  splitChatLog,
  tidyReply,
} from "./thread-handoff.js";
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

describe("handoffPreface", () => {
  function withHome<T>(fn: () => T): T {
    forgetChatMemory();
    const dir = mkdtempSync(join(tmpdir(), "iris-handoff-"));
    const before = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      return fn();
    } finally {
      if (before === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = before;
    }
  }

  it("keeps the end of a long reply, where its question is", () => {
    withHome(() => {
      const long = `${"Background detail. ".repeat(400)}\n\nShall I bring Venice in too?`;
      rememberTurn("claude", "first ask", long, { startedAt: Date.now() - 5000 });
      rememberUserPrompt("codex", "yes");
      const preface = handoffPreface();
      expect(preface).toContain("Shall I bring Venice in too?");
      expect(preface).toContain("waiting for the user's answer to: Shall I bring Venice in too?");
    });
  });

  it("does not repeat the prompt that is being sent now", () => {
    withHome(() => {
      rememberTurn("claude", "first ask", "Done. Want tests?", { startedAt: Date.now() - 5000 });
      rememberUserPrompt("codex", "yes please");
      expect(handoffPreface()).not.toContain("yes please");
    });
  });

  it("shows several turns from different programs", () => {
    withHome(() => {
      rememberTurn("claude", "one", "reply one", { startedAt: Date.now() - 4000 });
      rememberTurn("cursor", "two", "reply two", { startedAt: Date.now() - 3000 });
      rememberTurn("pool", "three", "reply three", { startedAt: Date.now() - 2000 });
      rememberUserPrompt("antigravity", "four");
      const preface = handoffPreface();
      for (const t of ["one", "reply one", "two", "reply two", "three", "reply three"])
        expect(preface).toContain(t);
      expect(preface).toContain("Assistant (cursor");
    });
  });

  it("keeps two identical short replies as two turns", () => {
    withHome(() => {
      rememberUserPrompt("claude", "yes", { startedAt: 1000 });
      rememberUserPrompt("claude", "yes", { startedAt: 2000 });
      rememberTurn("claude", "later", "ok", { startedAt: 3000 });
      expect((handoffPreface().match(/User: yes/g) ?? []).length).toBe(2);
    });
  });

  it("keeps replies from two programs that finish in the same millisecond", () => {
    withHome(() => {
      const now = Date.now();
      const clock = vi.spyOn(Date, "now").mockReturnValue(now);
      try {
        rememberTurn("claude", "one", "reply one", { startedAt: now - 4000 });
        rememberTurn("cursor", "two", "reply two", { startedAt: now - 3000 });
      } finally {
        clock.mockRestore();
      }
      const preface = handoffPreface();
      expect(preface).toContain("reply one");
      expect(preface).toContain("reply two");
      expect(preface).toContain("Assistant (cursor");
    });
  });

  it("is empty with no history", () => {
    withHome(() => expect(handoffPreface()).toBe(""));
  });
});

describe("clipMiddle", () => {
  it("leaves short text and keeps both ends of long text", () => {
    expect(clipMiddle("short", 100)).toBe("short");
    const out = clipMiddle(`START${"x".repeat(500)}END`, 100);
    expect(out.startsWith("START")).toBe(true);
    expect(out.endsWith("END")).toBe(true);
    expect(out.length).toBeLessThan(130);
  });
});
