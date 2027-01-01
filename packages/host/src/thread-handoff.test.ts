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
  clearNewChat,
  markNewChat,
  readNewChatSince,
  tidyReply,
  HANDOFF_TURNS,
  HANDOFF_LATEST_REPLY_CHARS,
  REPLY_LIMIT_CHARS,
  recordedReply,
  standingNotes,
  withHandoff,
} from "./thread-handoff.js";
import { selectScopedTools } from "./pool-tools.js";
import { cachedChatView, invalidateChatView } from "./chat-view-cache.js";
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

describe("the New chat cut and the unified view cache", () => {
  const withHome = (fn: () => void) => {
    const dir = mkdtempSync(join(tmpdir(), "iris-newchat-"));
    const before = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      fn();
    } finally {
      if (before === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = before;
    }
  };

  // The phone's poll sends the unified id every two seconds. With no cut set, that poll must not drop the cached view.
  it("keeps the cached unified view when a poll clears a cut that is not set", () => {
    withHome(() => {
      invalidateChatView();
      const compute = vi.fn(() => ({ id: "unified" }));
      cachedChatView("unified", compute);
      clearNewChat();
      cachedChatView("unified", compute);
      expect(compute).toHaveBeenCalledTimes(1);
    });
  });

  it("clears a cut that is set, and rebuilds the view once", () => {
    withHome(() => {
      invalidateChatView();
      const compute = vi.fn(() => ({ id: "unified" }));
      markNewChat(Date.now());
      cachedChatView("unified", compute);
      clearNewChat();
      expect(readNewChatSince()).toBe(0);
      cachedChatView("unified", compute);
      expect(compute).toHaveBeenCalledTimes(2);
    });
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
      if (before === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = before;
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

  it("starts empty after New chat: turns before the cutoff are not sent", () => {
    withHome(() => {
      const clock = vi.spyOn(Date, "now");
      try {
        clock.mockReturnValue(1_000_000);
        rememberTurn("claude", "old ask", "old reply", { startedAt: 900_000 });
        clock.mockReturnValue(2_000_000);
        const cutoff = Date.now();
        rememberUserPrompt("claude", "fresh ask", { startedAt: 2_000_500 });
        expect(handoffPreface()).toContain("old reply");
        expect(handoffPreface(undefined, cutoff)).toBe("");
      } finally {
        clock.mockRestore();
      }
    });
  });

  it("keeps turns after the cutoff and drops the ones before it", () => {
    withHome(() => {
      const clock = vi.spyOn(Date, "now");
      try {
        clock.mockReturnValue(1_000_000);
        rememberTurn("claude", "old ask", "old reply", { startedAt: 900_000 });
        clock.mockReturnValue(2_000_000);
        const cutoff = Date.now();
        rememberTurn("codex", "new ask", "new reply", { startedAt: 2_000_000 });
        rememberUserPrompt("claude", "next", { startedAt: 2_000_500 });
        const preface = handoffPreface(undefined, cutoff);
        expect(preface).toContain("new reply");
        expect(preface).not.toContain("old reply");
      } finally {
        clock.mockRestore();
      }
    });
  });

  it("after New chat, never points the prompt at the old chat's record files", () => {
    withHome(() => {
      const clock = vi.spyOn(Date, "now");
      try {
        clock.mockReturnValue(1_000_000);
        rememberTurn("claude", "old ask", "old reply", { startedAt: 900_000 });
        // The record files exist now, so without a cutoff the prompt would name them.
        expect(handoffPreface()).toContain("turns.jsonl");
        clock.mockReturnValue(2_000_000);
        const cutoff = Date.now();
        rememberUserPrompt("claude", "fresh ask", { startedAt: 2_000_500 });
        rememberTurn("codex", "new ask", "new reply", { startedAt: 2_000_600 });
        rememberUserPrompt("claude", "next", { startedAt: 2_000_700 });
        const preface = handoffPreface(undefined, cutoff);
        expect(preface).toContain("new reply");
        expect(preface).not.toContain("turns.jsonl");
        expect(preface).not.toContain("summary.md");
        expect(preface).not.toContain("old reply");
      } finally {
        clock.mockRestore();
      }
    });
  });

  it("does not repeat a stored repo lock line from older turns", () => {
    withHome(() => {
      const now = Date.now();
      rememberUserPrompt(
        "claude",
        "Iris repository lock: edit only C:/x (x). Do not open or change any other repository.\n\nhello there",
        { startedAt: now - 5000 },
      );
      rememberUserPrompt("claude", "next", { startedAt: now });
      const preface = handoffPreface();
      expect(preface).toContain("hello there");
      expect(preface).not.toContain("Do not open or change");
    });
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

describe("New chat cutoff on disk", () => {
  it("survives a reload: the cutoff is read back from the file, and clearing removes it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-newchat-"));
    const before = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const { markNewChat, readNewChatSince, clearNewChat } = await import("./thread-handoff.js");
      expect(readNewChatSince()).toBe(0);
      markNewChat(1_700_000_000_000);
      expect(readNewChatSince()).toBe(1_700_000_000_000);
      clearNewChat();
      expect(readNewChatSince()).toBe(0);
    } finally {
      if (before === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = before;
    }
  });
});

/** Runs `fn` with a fresh IRIS_HOME, so the chat log starts empty. */
function inHome<T>(fn: (dir: string) => T): T {
  forgetChatMemory();
  const dir = mkdtempSync(join(tmpdir(), "iris-record-"));
  const before = process.env.IRIS_HOME;
  process.env.IRIS_HOME = dir;
  try {
    return fn(dir);
  } finally {
    if (before === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = before;
  }
}

describe("the record the next turn reads", () => {
  it("keeps every text block of a turn, so a list written before a tool call is kept", () => {
    const list = ["## Top 10", "1. First", "2. Second"].join("\n");
    expect(recordedReply([list, "Checks passed."], "end_turn")).toBe(`${list}\n\nChecks passed.`);
  });

  it("writes a plain marker, never the stop reason, when a turn has no text", () => {
    expect(recordedReply([], "end_turn")).toBe("(no text reply)");
    expect(recordedReply(["  ", ""], "interrupted")).toBe("(stopped before a reply)");
    expect(recordedReply([null], "cancelled")).toBe("(stopped before a reply)");
  });

  it("keeps only the prompt of a turn handed to another app, as before", () => {
    expect(recordedReply([], "submitted")).toBe("");
  });

  it("keeps the end of a reply longer than the store limit, where its question is", () => {
    inHome((dir) => {
      rememberTurn(
        "claude",
        "ask",
        `${"Background detail. ".repeat(600)}\n\nFINAL QUESTION: which one?`,
      );
      const stored = readFileSync(join(dir, "chat-log.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { role: string; text: string })
        .find((r) => r.role === "assistant")!.text;
      expect(stored.length).toBeLessThan(8100);
      expect(stored.endsWith("FINAL QUESTION: which one?")).toBe(true);
    });
  });

  it("shows the ten latest turns, not five: each turn is a prompt and its reply", () => {
    expect(HANDOFF_TURNS).toBe(10);
    inHome(() => {
      const clock = vi.spyOn(Date, "now");
      try {
        for (let i = 1; i <= 12; i += 1) {
          const at = 1_000_000 + i * 1000;
          clock.mockReturnValue(at + 500);
          rememberTurn("claude", `ask ${i}`, `reply ${i}`, { startedAt: at });
        }
        clock.mockReturnValue(1_020_000);
        rememberUserPrompt("claude", "the current ask", { startedAt: 1_020_000 });
        const preface = handoffPreface();
        for (let i = 3; i <= 12; i += 1) expect(preface).toContain(`reply ${i}`);
        expect(preface).not.toContain("reply 2");
        expect(preface).not.toContain("the current ask");
      } finally {
        clock.mockRestore();
      }
    });
  });

  it("keeps a ten-item list whole when it is an older reply", () => {
    inHome(() => {
      const clock = vi.spyOn(Date, "now");
      try {
        const items = Array.from(
          { length: 10 },
          (_, i) => `${i + 1}. Item ${i + 1}: a short reason this one matters to a photographer`,
        );
        clock.mockReturnValue(2_000_000);
        rememberTurn("claude", "give me a top 10", ["## Top 10", ...items].join("\n"), {
          startedAt: 1_999_000,
        });
        clock.mockReturnValue(2_001_500);
        rememberTurn("claude", "thanks", "Sure.", { startedAt: 2_001_000 });
        clock.mockReturnValue(2_002_000);
        rememberUserPrompt("claude", "current", { startedAt: 2_002_000 });
        const preface = handoffPreface();
        // The middle of the list is the part a short cut would lose.
        expect(preface).toContain("1. Item 1:");
        expect(preface).toContain("5. Item 5:");
        expect(preface).toContain("10. Item 10:");
      } finally {
        clock.mockRestore();
      }
    });
  });
});

describe("standing notes on every prompt", () => {
  it("asks for replies under the limit, and says the notes are background", () => {
    expect(REPLY_LIMIT_CHARS).toBe(8000);
    expect(standingNotes()).toContain(
      `under ${REPLY_LIMIT_CHARS.toLocaleString("en-US")} characters`,
    );
    expect(standingNotes()).toMatch(/are background for you/);
    expect(standingNotes()).toMatch(/Do not mention them, or other repositories, in your reply/);
  });

  it("puts the notes in the prompt on the first turn too, before the user's text", () => {
    inHome(() => {
      const prompt = withHandoff("hello there");
      expect(prompt).toContain(standingNotes());
      expect(prompt.endsWith("hello there")).toBe(true);
    });
  });

  it("uses none of the words that make the pool route offer extra tools", () => {
    const names = [
      "generate_image",
      "inspect_document",
      "notebook_edit",
      "lsp_symbol",
      "find_references",
      "ast_rewrite",
      "spawn_subagents",
      "subagent_status",
      "subagent_message",
      "git_diff",
      "git_helper",
      "list_repos",
      "save_memory",
      "load_skill",
      "save_skill",
      "browser_action",
      "device_action",
      "shell_session",
      "sqlite_inspect",
      "sqlite_query",
      "worktree_list",
      "worktree_prune",
    ];
    const tools = names.map((name) => ({ function: { name } }));
    expect(selectScopedTools(tools, { prompt: standingNotes() })).toEqual([]);
  });

  it("keeps a reply at the limit whole in the next prompt", () => {
    inHome(() => {
      const clock = vi.spyOn(Date, "now");
      try {
        const head = "HEAD-MARK ";
        const tail = " TAIL-MARK";
        const reply = head + "w".repeat(REPLY_LIMIT_CHARS - head.length - tail.length) + tail;
        expect(reply.length).toBe(REPLY_LIMIT_CHARS);
        clock.mockReturnValue(3_000_000);
        rememberTurn("claude", "give me the full answer", reply, { startedAt: 2_999_000 });
        clock.mockReturnValue(3_001_000);
        rememberUserPrompt("claude", "next", { startedAt: 3_001_000 });
        expect(handoffPreface()).toContain(reply);
      } finally {
        clock.mockRestore();
      }
    });
  });

  it("shows the newest reply up to the same limit the models are asked to keep", () => {
    expect(HANDOFF_LATEST_REPLY_CHARS).toBe(REPLY_LIMIT_CHARS);
  });
});

describe("rememberTurn message id", () => {
  it("writes the reply's message id on the reply, so the phone can branch from it", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-handoff-msg-"));
    const before = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      rememberTurn("antigravity", "plan it", "Here is the plan.", { messageId: "msg-42" });
      const rows = readFileSync(join(dir, "chat-log.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { role: string; messageId?: string });
      expect(rows.find((r) => r.role === "assistant")!.messageId).toBe("msg-42");
      expect(rows.find((r) => r.role === "user")!.messageId).toBeUndefined();
    } finally {
      if (before === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = before;
    }
  });
});
