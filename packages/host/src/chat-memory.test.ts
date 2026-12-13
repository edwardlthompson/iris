import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  CHAT_SUMMARY_CHARS,
  CHAT_TURN_CHARS,
  appendChatTurn,
  chatFolderName,
  chatMemoryFiles,
  chatMemoryHint,
  isNoticeOnly,
  nextChatState,
  renderChatSummary,
  scrubChatText,
} from "./chat-memory.js";
import {
  forgetChatMemory,
  handoffPreface,
  rememberTurn,
  rememberUserPrompt,
} from "./thread-handoff.js";

const homes: string[] = [];
function freshHome(): string {
  const home = mkdtempSync(join(tmpdir(), "iris-chatmem-"));
  homes.push(home);
  return home;
}

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function readRows(home: string, chatId: string): Array<{ role: string; text: string }> {
  const file = join(home, "chats", chatFolderName(chatId), "turns.jsonl");
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { role: string; text: string });
}

describe("the full chat log", () => {
  it("keeps the first turn of a long chat", () => {
    const home = freshHome();
    appendChatTurn(home, "chat-a", {
      leg: "claude",
      role: "user",
      text: "FIRST request about the image tab",
      ts: 1,
    });
    for (let i = 0; i < 400; i += 1) {
      appendChatTurn(home, "chat-a", {
        leg: "claude",
        role: "assistant",
        text: `reply ${i}`,
        ts: 2 + i,
      });
    }
    const rows = readRows(home, "chat-a");
    expect(rows).toHaveLength(401);
    expect(rows[0]?.text).toBe("FIRST request about the image tab");
  });

  it("keeps a long turn in full, up to the per-turn cap", () => {
    const home = freshHome();
    const long = "y".repeat(20_000);
    appendChatTurn(home, "chat-a", { leg: "claude", role: "assistant", text: long, ts: 1 });
    expect(readRows(home, "chat-a")[0]?.text).toBe(long);
    expect(CHAT_TURN_CHARS).toBeGreaterThan(20_000);
  });

  it("skips notice-only placeholders, which are not chat turns", () => {
    expect(isNoticeOnly("Reply ready")).toBe(true);
    expect(isNoticeOnly("Submitted to Claude Code (cloud)")).toBe(true);
    expect(isNoticeOnly("Stopped: rate_limit")).toBe(true);
    expect(isNoticeOnly("Image ready")).toBe(true);
    expect(isNoticeOnly("Here is the plan.")).toBe(false);
    const home = freshHome();
    appendChatTurn(home, "chat-a", {
      leg: "claude",
      role: "assistant",
      text: "Reply ready",
      ts: 1,
    });
    expect(() => readFileSync(join(home, "chats", "chat-a", "turns.jsonl"), "utf8")).toThrow();
  });
});

describe("the short summary", () => {
  it("stays under its cap however long the chat grows, and keeps the first request", () => {
    const home = freshHome();
    const long = "x".repeat(5000);
    appendChatTurn(home, "chat-b", {
      leg: "claude",
      role: "user",
      text: "The first request, kept in the summary.",
      ts: 1,
    });
    for (let i = 0; i < 300; i += 1) {
      appendChatTurn(home, "chat-b", {
        leg: "claude",
        role: "user",
        text: `request ${i} ${long}`,
        ts: 2 + 2 * i,
      });
      appendChatTurn(home, "chat-b", {
        leg: "claude",
        role: "assistant",
        text: `reply ${i} ${long}`,
        ts: 3 + 2 * i,
      });
    }
    const summary = readFileSync(join(home, "chats", "chat-b", "summary.md"), "utf8");
    expect(summary.length).toBeLessThanOrEqual(CHAT_SUMMARY_CHARS);
    expect(summary).toContain("Turns so far: 601");
    expect(summary).toContain("The first request, kept in the summary.");
    expect(summary).toContain("request 299");
  });

  it("names the newest requests and the latest reply, one line each", () => {
    let state = nextChatState(
      { turns: 0, firstRequest: "", recentRequests: [], latestReply: "" },
      { leg: "claude", role: "user", text: "Add\nthe tab", ts: 1 },
    );
    state = nextChatState(state, {
      leg: "claude",
      role: "assistant",
      text: "Done.\n\nTests pass.",
      ts: 2,
    });
    const summary = renderChatSummary(state);
    expect(summary).toContain("Turns so far: 2");
    expect(summary).toContain("- Add the tab");
    expect(summary).toContain("Latest reply: Done. Tests pass.");
  });
});

describe("no secrets in either file", () => {
  it("removes API keys, bearer tokens and pairing codes before writing", () => {
    const home = freshHome();
    appendChatTurn(home, "chat-c", {
      leg: "claude",
      role: "user",
      text: "use key sk-ABC123DEF456 and pairing code: 482913 with Bearer abc.def-ghijkl123",
      ts: 1,
    });
    const log = readFileSync(join(home, "chats", "chat-c", "turns.jsonl"), "utf8");
    const summary = readFileSync(join(home, "chats", "chat-c", "summary.md"), "utf8");
    for (const text of [log, summary]) {
      expect(text).not.toContain("sk-ABC123DEF456");
      expect(text).not.toContain("482913");
      expect(text).not.toContain("abc.def-ghijkl123");
    }
    expect(log).toContain("[secret removed]");
    expect(scrubChatText("ghp_abcdefghijklmnopqrstuvwxyz")).toBe("[secret removed]");
  });
});

describe("the chat handler passes the chat id everywhere a turn is recorded or handed off", () => {
  const control = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "control.ts"), "utf8");

  it("records the active chat on each prompt and reply", () => {
    // One user prompt, and one reply for each of the claude, pool and CLI-leg paths, plus error paths.
    const matches = control.match(/chatId: (?:activeChat\.get\(ws\)|turnChatId)/g)?.length ?? 0;
    expect(matches).toBeGreaterThanOrEqual(8);
  });

  it("hands the active chat's id and the New chat cutoff to both handoff builders", () => {
    expect(
      control.match(
        /withHandoff\([^;]*activeChat\.get\(ws\),\s*unifiedSince\(ws, activeChat\.get\(ws\)\)/g,
      )?.length,
    ).toBe(2);
  });
});

describe("the chat folders and the handoff pointer", () => {
  it("keeps each chat in its own folder, and an odd id cannot leave the chats folder", () => {
    expect(chatFolderName("abc-123")).toBe("abc-123");
    expect(chatFolderName(undefined)).toBe("default");
    expect(chatFolderName("../../etc")).not.toMatch(/[./\\]/);
    expect(chatMemoryFiles("abc")).toEqual({
      log: "chats/abc/turns.jsonl",
      summary: "chats/abc/summary.md",
    });
  });

  it("points the next model at both files, relative to the Iris home", () => {
    const hint = chatMemoryHint("abc");
    expect(hint).toContain("chats/abc/turns.jsonl");
    expect(hint).toContain("chats/abc/summary.md");
    expect(hint).not.toMatch(/[A-Za-z]:\\|\/Users\//);
  });

  it("rememberUserPrompt and rememberTurn write the chat's own log, and the handoff names it", () => {
    const home = freshHome();
    const previous = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
    try {
      forgetChatMemory();
      rememberUserPrompt("claude", "plan the images tab", { startedAt: 1000, chatId: "chat-d" });
      rememberTurn("claude", "plan the images tab", "Here is the plan.", {
        startedAt: 1000,
        chatId: "chat-d",
      });
      expect(readRows(home, "chat-d").map((r) => r.role)).toEqual(["user", "assistant"]);
      expect(handoffPreface("chat-d")).toContain("chats/chat-d/turns.jsonl");
    } finally {
      if (previous === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = previous;
    }
  });
});
