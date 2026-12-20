import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { UnifiedEvent } from "./sources-cursor.js";
import { invalidateChatView } from "./chat-view-cache.js";
import { buildUnifiedChat, keepChatTurns, loadChatView } from "./unified-chat.js";

const dirs: string[] = [];
const envKeys = [
  "CURSOR_PROJECTS_DIR",
  "ANTIGRAVITY_BRAIN_DIR",
  "CLAUDE_PROJECTS_DIR",
  "IRIS_HOME",
] as const;
const savedEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of envKeys) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("unified multi-source chat compilation", () => {
  it("merges Cursor, Antigravity, Claude Code, and Iris log chronologically and deduplicates", () => {
    const root = mkdtempSync(join(tmpdir(), "iris-unified-"));
    dirs.push(root);
    const cursorDir = join(root, "cursor");
    const brainDir = join(root, "brain");
    const claudeDir = join(root, "claude");
    const irisDir = join(root, "iris");
    process.env.CURSOR_PROJECTS_DIR = cursorDir;
    process.env.ANTIGRAVITY_BRAIN_DIR = brainDir;
    process.env.CLAUDE_PROJECTS_DIR = claudeDir;
    process.env.IRIS_HOME = irisDir;

    // 1. Cursor transcript + terminal output
    const cProj = join(cursorDir, "c-Users-edwar-Iris");
    mkdirSync(join(cProj, "agent-transcripts", "c1"), { recursive: true });
    mkdirSync(join(cProj, "terminals"), { recursive: true });
    writeFileSync(
      join(cProj, "terminals", "100.txt"),
      '---\ncommand: "pnpm test"\nstarted_at: 2026-11-26T22:39:05.000Z\nexit_code: 0\n---\n7 passed\n',
    );
    writeFileSync(
      join(cProj, "agent-transcripts", "c1", "c1.jsonl"),
      [
        JSON.stringify({
          role: "user",
          message: {
            content: [
              {
                type: "text",
                text: "<timestamp>Thursday, Nov 26, 2026, 6:39 PM (UTC-4)</timestamp>\n<user_query>Smoke test Iris</user_query>",
              },
            ],
          },
        }),
        JSON.stringify({
          role: "assistant",
          message: {
            content: [{ type: "tool_use", name: "Shell", input: { command: "pnpm test" } }],
          },
        }),
        JSON.stringify({
          role: "assistant",
          message: { content: [{ type: "text", text: "Cursor smoke OK." }] },
        }),
      ].join("\n"),
    );

    // 2. Claude Code transcript
    const clProj = join(claudeDir, "proj-a");
    mkdirSync(clProj, { recursive: true });
    writeFileSync(
      join(clProj, "s1.jsonl"),
      [
        JSON.stringify({
          type: "user",
          timestamp: "2026-11-26T22:40:00Z",
          message: { role: "user", content: "Check Claude session" },
        }),
        JSON.stringify({
          type: "user",
          timestamp: "2026-11-26T22:40:01Z",
          message: {
            role: "user",
            content:
              "<local-command-caveat>The command below was run directly in Claude Code...</local-command-caveat>",
          },
        }),
        JSON.stringify({
          type: "user",
          timestamp: "2026-11-26T22:40:01Z",
          message: {
            role: "user",
            content:
              "<command-name>/usage</command-name>\n<command-message>usage</command-message>",
          },
        }),
        JSON.stringify({
          type: "assistant",
          timestamp: "2026-11-26T22:40:02Z",
          message: { role: "assistant", content: [{ type: "text", text: "Claude reply." }] },
        }),
      ].join("\n"),
    );

    // 3. Antigravity brain transcript
    const agConv = join(brainDir, "conv-ag-1", ".system_generated", "logs");
    mkdirSync(agConv, { recursive: true });
    writeFileSync(
      join(agConv, "transcript.jsonl"),
      [
        JSON.stringify({
          type: "USER_INPUT",
          created_at: "2026-11-26T22:43:09Z",
          content: "<USER_REQUEST>\nCommit, push, and release.\n</USER_REQUEST>",
        }),
        JSON.stringify({
          type: "MODEL",
          created_at: "2026-11-26T22:43:10Z",
          content: "",
          tool_calls: [{ name: "run_command", args: { CommandLine: '"git status"' } }],
        }),
        JSON.stringify({
          type: "GENERIC",
          created_at: "2026-11-26T22:43:12Z",
          content: "Command exited with code 0.\nOn branch main",
        }),
        JSON.stringify({
          type: "MODEL",
          created_at: "2026-11-26T22:43:15Z",
          content: "Released v1.20.0.",
        }),
      ].join("\n"),
    );

    // 4. Iris chat-log.jsonl (one duplicate prompt + one CLI-only error)
    mkdirSync(irisDir, { recursive: true });
    writeFileSync(
      join(irisDir, "chat-log.jsonl"),
      [
        JSON.stringify({
          leg: "antigravity",
          role: "user",
          text: "Commit, push, and release.",
          ts: Date.parse("2026-11-26T22:43:09Z"),
        }),
        JSON.stringify({
          leg: "claude",
          role: "assistant",
          text: "Not logged in · Please run /login",
          ts: Date.parse("2026-11-26T22:41:00Z"),
        }),
      ].join("\n"),
    );

    const unified = buildUnifiedChat();
    expect(unified.id).toBe("unified");
    const joined = unified.items.map((i) => i.t).join("\n---\n");
    expect(joined).toContain("Smoke test Iris");
    expect(joined).toContain("$ pnpm test");
    expect(joined).toContain("exit 0");
    expect(joined).toContain("Cursor smoke OK.");
    expect(joined).not.toContain("Check Claude session");
    expect(joined).not.toContain("Claude reply.");
    expect(joined).not.toContain("<local-command-caveat>");
    expect(joined).not.toContain("<command-name>/usage</command-name>");
    expect(joined).toContain("Commit, push, and release.");
    expect(joined).not.toContain("$ git status");
    expect(joined).not.toContain("Released v1.20.0.");

    // Duplicate Antigravity prompt from chat-log.jsonl should appear only once
    const commitMatches = unified.items.filter(
      (i) => i.k === "human" && i.t.includes("Commit, push, and release."),
    );
    expect(commitMatches).toHaveLength(1);

    // Loading ag:<id> directly returns valid { k, t } items
    const agView = loadChatView("ag:conv-ag-1");
    expect(agView.items.length).toBe(3);
    expect(agView.items[0]!.k).toBe("human");
    expect(agView.items[1]!.k).toBe("tool");
    expect(agView.items[2]!.k).toBe("assistant");
  });
});

function ev(k: UnifiedEvent["k"], t: string, ts: number): UnifiedEvent {
  return { k, t, source: "Iris", ts, seq: ts };
}

describe("unified chat window", () => {
  it("keeps every prompt and reply even when tool steps far outnumber them", () => {
    const chat = [ev("human", "first prompt", 1), ev("assistant", "first reply", 2)];
    const steps = Array.from({ length: 500 }, (_, i) => ev("tool", `step ${i}`, 10 + i));
    const kept = keepChatTurns([...chat, ...steps], 180, 2000);
    expect(kept.filter((e) => e.k !== "tool").map((e) => e.t)).toEqual([
      "first prompt",
      "first reply",
    ]);
    expect(kept.filter((e) => e.k === "tool")).toHaveLength(180);
    expect(kept.at(-1)!.t).toBe("step 499");
  });

  it("caps prompts and replies only at the chat limit, keeping the newest", () => {
    const events = Array.from({ length: 10 }, (_, i) => ev("human", `p${i}`, i));
    expect(keepChatTurns(events, 180, 4).map((e) => e.t)).toEqual(["p6", "p7", "p8", "p9"]);
  });

  it("shows the codebot's full record from the first prompt to the last reply", () => {
    const root = mkdtempSync(join(tmpdir(), "iris-unified-record-"));
    dirs.push(root);
    // Point every other source at an empty folder, so only the codebot's record is read.
    process.env.IRIS_HOME = root;
    process.env.CURSOR_PROJECTS_DIR = join(root, "none-cursor");
    process.env.ANTIGRAVITY_BRAIN_DIR = join(root, "none-brain");
    process.env.CLAUDE_PROJECTS_DIR = join(root, "none-claude");
    mkdirSync(join(root, "chats", "default"), { recursive: true });
    {
      const rows: string[] = [];
      for (let i = 1; i <= 250; i += 1) {
        const ts = Date.parse("2026-12-05T18:00:00Z") + i * 60_000;
        rows.push(
          JSON.stringify({ leg: "claude", role: "user", text: `Turn ${i} prompt`, ts }),
          JSON.stringify({ leg: "claude", role: "assistant", text: `Turn ${i} reply`, ts: ts + 1 }),
        );
      }
      writeFileSync(join(root, "chats", "default", "turns.jsonl"), `${rows.join("\n")}\n`);
      const unified = buildUnifiedChat();
      const humans = unified.items.filter((i) => i.k === "human");
      const replies = unified.items.filter((i) => i.k === "assistant");
      expect(humans).toHaveLength(250);
      expect(replies).toHaveLength(250);
      expect(humans[0]!.body).toBe("Turn 1 prompt");
      expect(replies.at(-1)!.body).toBe("Turn 250 reply");
    }
  });
});

describe("unified chat after New chat", () => {
  it("shows only what was said since the cutoff, and the full history without one", () => {
    const root = mkdtempSync(join(tmpdir(), "iris-unified-since-"));
    dirs.push(root);
    process.env.CURSOR_PROJECTS_DIR = join(root, "cursor");
    process.env.ANTIGRAVITY_BRAIN_DIR = join(root, "brain");
    process.env.CLAUDE_PROJECTS_DIR = join(root, "claude");
    process.env.IRIS_HOME = join(root, "iris");
    mkdirSync(join(root, "iris"), { recursive: true });
    const cutoff = Date.parse("2026-11-26T23:00:00Z");
    writeFileSync(
      join(root, "iris", "chat-log.jsonl"),
      [
        JSON.stringify({
          leg: "claude",
          role: "user",
          text: "Old question before the reset",
          ts: cutoff - 60_000,
        }),
        JSON.stringify({
          leg: "claude",
          role: "assistant",
          text: "Old answer before the reset",
          ts: cutoff - 59_000,
        }),
        JSON.stringify({
          leg: "claude",
          role: "user",
          text: "Fresh question after the reset",
          ts: cutoff + 60_000,
        }),
      ].join("\n"),
    );
    invalidateChatView();

    const full = buildUnifiedChat()
      .items.map((i) => i.t)
      .join("\n");
    expect(full).toContain("Old question before the reset");

    const fresh = buildUnifiedChat(cutoff)
      .items.map((i) => i.t)
      .join("\n");
    expect(fresh).not.toContain("Old question before the reset");
    expect(fresh).not.toContain("Old answer before the reset");
    expect(fresh).toContain("Fresh question after the reset");

    // The poll path caches by key: the cut view must not be served from the full view's entry.
    const polled = loadChatView()
      .items.map((i) => i.t)
      .join("\n");
    const cut = loadChatView(undefined, cutoff)
      .items.map((i) => i.t)
      .join("\n");
    expect(polled).toContain("Old question before the reset");
    expect(cut).not.toContain("Old question before the reset");
    expect(cut).toContain("Fresh question after the reset");
    invalidateChatView();
  });
});

describe("unified chat branch points", () => {
  it("marks a reply that has a message id with the leg and the id to branch from", () => {
    const root = mkdtempSync(join(tmpdir(), "iris-unified-branch-"));
    dirs.push(root);
    process.env.IRIS_HOME = root;
    process.env.CURSOR_PROJECTS_DIR = join(root, "none-cursor");
    process.env.ANTIGRAVITY_BRAIN_DIR = join(root, "none-brain");
    process.env.CLAUDE_PROJECTS_DIR = join(root, "none-claude");
    mkdirSync(join(root, "chats", "default"), { recursive: true });
    const ts = Date.parse("2026-12-05T18:00:00Z");
    writeFileSync(
      join(root, "chats", "default", "turns.jsonl"),
      [
        JSON.stringify({ leg: "antigravity", role: "user", text: "Plan it", ts }),
        JSON.stringify({
          leg: "antigravity",
          role: "assistant",
          text: "Plan ready",
          ts: ts + 1,
          messageId: "m-9",
        }),
        JSON.stringify({ leg: "claude", role: "assistant", text: "Other reply", ts: ts + 2 }),
      ].join("\n") + "\n",
    );
    const items = buildUnifiedChat().items;
    const reply = items.find((i) => i.body === "Plan ready")!;
    expect(reply.branch).toEqual({ leg: "antigravity", atMessageId: "m-9" });
    expect(items.find((i) => i.body === "Other reply")!.branch).toBeUndefined();
    expect(items.find((i) => i.k === "human")!.branch).toBeUndefined();
  });
});
