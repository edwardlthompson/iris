import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCliPrompt, type CliStreamEvent } from "./cli-leg-prompt.js";
import { cursorSpec } from "./cli-leg-specs.js";
import { createCliSessionStore } from "./cli-sessions.js";

const here = dirname(fileURLToPath(import.meta.url));
const fakeAgent = join(here, "..", "..", "adapter-acp", "fixtures", "fake-acp-agent.mjs");

describe("runCliPrompt", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-cli-prompt-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function input(over: Partial<Parameters<typeof runCliPrompt>[0]> = {}) {
    const events: CliStreamEvent[] = [];
    const base = {
      spec: { ...cursorSpec(process.execPath), args: [fakeAgent] },
      level: "turbo" as const,
      text: "echo:hello",
      cwd: here,
      chatKey: "chat-1",
      newChat: false,
      sessions: createCliSessionStore(join(dir, "sessions.json")),
      askPhone: async () => true,
      stream: (e: CliStreamEvent) => events.push(e),
    };
    return { events, input: { ...base, ...over } };
  }

  it("runs the prompt and keeps the session for the chat", async () => {
    const { input: first } = input();
    const result = await runCliPrompt(first);
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toContain("echo:hello");
    expect(first.sessions.get("cursor", "chat-1")).toBe("fake-1");
  });

  it("resumes the chat's session on the next prompt, and starts fresh for a new chat", async () => {
    const sessions = createCliSessionStore(join(dir, "sessions.json"));
    sessions.set("cursor", "chat-1", "fake-1");
    const resumed = await runCliPrompt(input({ sessions }).input);
    expect(resumed.resumed).toBe(true);

    const fresh = await runCliPrompt(input({ sessions, newChat: true }).input);
    expect(fresh.resumed).toBe(false);
  });

  it("branches a chat with session/fork and remembers that the agent can fork", async () => {
    const sessions = createCliSessionStore(join(dir, "sessions.json"));
    sessions.set("cursor", "chat-1", "fake-1");
    expect(sessions.canFork("cursor")).toBeNull();
    const out = await runCliPrompt(
      input({ sessions, chatKey: "chat-2", branchFromChatKey: "chat-1" }).input,
    );
    expect(out.forked).toBe(true);
    expect(sessions.get("cursor", "chat-2")).toBe("fake-1-fork");
    expect(sessions.get("cursor", "chat-1")).toBe("fake-1");
    expect(sessions.canFork("cursor")).toBe(true);
  });

  it("falls back to a new session and records no fork support for an agent without it", async () => {
    const sessions = createCliSessionStore(join(dir, "sessions.json"));
    sessions.set("cursor", "chat-1", "fake-1");
    const run = input({ sessions, chatKey: "chat-2", branchFromChatKey: "chat-1" }).input;
    const out = await runCliPrompt({
      ...run,
      spec: { ...run.spec, args: [fakeAgent, "--no-fork"] },
    });
    expect(out.forked).toBe(false);
    expect(sessions.canFork("cursor")).toBe(false);
  });

  it("streams the tool steps of a turn to the live feed", async () => {
    const { events, input: run } = input({ text: "perm", level: "turbo" });
    await runCliPrompt(run);
    expect(events).toEqual([
      expect.objectContaining({ kind: "tool", name: "npm test", verb: "running" }),
      expect.objectContaining({ kind: "result", ok: true }),
    ]);
  });

  it("can be stopped from outside, and then ends as cancelled", async () => {
    let cancelRun: (() => void) | undefined;
    const { input: run } = input({
      text: "hang",
      trackRun: (cancel) => {
        cancelRun = cancel;
        return () => undefined;
      },
    });
    const pending = runCliPrompt(run);
    await vi.waitFor(() => expect(cancelRun).toBeDefined());
    cancelRun?.();
    const result = await pending;
    expect(result.stopReason).toBe("cancelled");
  }, 30_000);

  it("records the run's process while it runs, and clears the record when it ends", async () => {
    const added: Array<{ pid: number; leg: string }> = [];
    const removed: number[] = [];
    const { input: run } = input({
      text: "echo:hi",
      runs: {
        add: (record) => added.push({ pid: record.pid, leg: record.leg }),
        remove: (pid) => removed.push(pid),
      },
    });
    await runCliPrompt(run);
    expect(added).toEqual([expect.objectContaining({ leg: "cursor" })]);
    expect(removed).toEqual([added[0]?.pid]);
  });

  it("asks the phone before a command on Auto and reports the decision", async () => {
    const asked: string[] = [];
    const { input: run } = input({
      text: "perm",
      level: "auto",
      askPhone: async (summary) => {
        asked.push(summary);
        return false;
      },
    });
    const result = await runCliPrompt(run);
    expect(asked).toEqual(["execute: npm test"]);
    expect(result.permissions[0]?.decision).toBe("reject");
  });
});
