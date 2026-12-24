import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { addTypedMemory } from "./bot-identity.js";
import { ingestBotKb, listBotKb } from "./bot-kb.js";
import { botSpendThisMonth, recordBotSpend } from "./bot-multimodel.js";
import { readBotThread, setBotThreadVote } from "./bot-threads.js";
import { listBotProjects, saveBotProject } from "./bot-projects.js";
import { listChatMetas, setChatMeta } from "./chat-meta.js";
import { listStepCheckpoints, recordStepCheckpoint } from "./checkpoints.js";
import { addDiffComment } from "./diff-comments.js";
import { saveLocalTask } from "./connectors/tasks-contacts.js";
import { readHarnessScores, recordHarnessScore } from "./self-bench.js";
import { readRepoChatState, saveRepoChatState } from "./thread-handoff.js";

// Rule R-02 (docs/IRIS_RULES.md), checked at the write: a file that cannot be read is kept aside under a new name, and
// the write that follows saves the new content without erasing the damaged bytes. Each case damages one owner file,
// runs the write that used to erase it, and checks the kept bytes and the new content.

let home: string;
let logSpy: MockInstance<typeof console.error>;
const savedHome = process.env.IRIS_HOME;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-kept-aside-"));
  process.env.IRIS_HOME = home;
  logSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  logSpy.mockRestore();
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** Writes damaged bytes where the owner file lives, creating its folder first. */
function damage(dir: string, name: string, bytes: string): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), bytes, "utf8");
}

/** Asserts exactly one kept copy of `name` in `dir`, holding the damaged bytes. */
function expectKept(dir: string, name: string, bytes: string): void {
  const kept = readdirSync(dir).filter((n) => n.startsWith(`${name}.unreadable-`));
  expect(kept).toHaveLength(1);
  expect(readFileSync(join(dir, kept[0]!), "utf8")).toBe(bytes);
  expect(logSpy.mock.calls.flat().join(" ")).toMatch(new RegExp(`${name} is not usable.*kept as`));
}

describe("a damaged owner file is kept aside before the next write saves over it (R-02)", () => {
  it("bot typed memory keeps the damaged list and saves the new entry", () => {
    damage(join(home, "typed-memory"), "bot1.json", "[{broken");

    const list = addTypedMemory("bot1", {
      tier: "semantic",
      text: "likes tea",
      source: "chat",
      confidence: 0.9,
    });

    expect(list.map((e) => e.text)).toEqual(["likes tea"]);
    expectKept(join(home, "typed-memory"), "bot1.json", "[{broken");
  });

  it("bot knowledge base keeps the damaged list and ingests the new note", () => {
    damage(join(home, "bot-kb"), "bot1.json", "[[ nope");

    const rows = ingestBotKb("bot1", { title: "Notes", text: "Tea is green." });

    expect(rows).toHaveLength(1);
    expect(listBotKb("bot1")).toHaveLength(1);
    expectKept(join(home, "bot-kb"), "bot1.json", "[[ nope");
  });

  it("bot spend keeps the damaged map and records the new spend", () => {
    damage(home, "bot-spend.json", "{{damaged");

    expect(recordBotSpend("bot1", 0.5)).toBe(0.5);
    expect(botSpendThisMonth("bot1")).toBe(0.5);
    expectKept(home, "bot-spend.json", "{{damaged");
  });

  it("bot projects keep the damaged list and save the new project", () => {
    damage(home, "bot-projects.json", "[oops");

    expect(saveBotProject({ name: "Plan" })).toHaveLength(1);
    expect(listBotProjects()).toHaveLength(1);
    expectKept(home, "bot-projects.json", "[oops");
  });

  it("chat metadata keeps the damaged map and saves the new pin", () => {
    damage(home, "chat-meta.json", "{pin");

    expect(setChatMeta("chat1", { pinned: true }).pinned).toBe(true);
    expect(listChatMetas().map((m) => m.chatId)).toEqual(["chat1"]);
    expectKept(home, "chat-meta.json", "{pin");
  });

  it("local tasks keep the damaged list and save the new task", () => {
    damage(home, "tasks.json", "[task");

    expect(saveLocalTask({ title: "Buy milk" })).toHaveLength(1);
    expectKept(home, "tasks.json", "[task");
  });

  it("diff comments keep the damaged list and save the new comment", () => {
    const root = join(home, "repo");
    damage(join(root, ".iris"), "diff-comments.json", "[[broken");

    expect(addDiffComment(root, { file: "a.ts", line: 3, body: "rename" })).toHaveLength(1);
    expectKept(join(root, ".iris"), "diff-comments.json", "[[broken");
  });

  it("the thread vote writes a damaged line back byte for byte and changes only the voted entry", () => {
    const dir = join(home, "bot-threads");
    const lines = [
      '{"role":"user","text":"a","at":1}',
      "{damaged line",
      '{"role":"bot","text":"b","at":2}',
    ];
    damage(dir, "bot1.jsonl", `${lines.join("\n")}\n`);

    const entries = setBotThreadVote("bot1", 0, "up");

    expect(entries.map((e) => e.text)).toEqual(["a", "b"]);
    const after = readFileSync(join(dir, "bot1.jsonl"), "utf8").split("\n");
    expect(after).toContain("{damaged line");
    expect(after[0]).toBe('{"role":"user","text":"a","at":1,"vote":"up"}');
    expect(after[2]).toBe('{"role":"bot","text":"b","at":2}');
    expect(readBotThread("bot1").map((e) => e.vote)).toEqual(["up", undefined]);
  });

  it("the repo chat state keeps the damaged file and saves the new repo's state", () => {
    damage(home, "repo-chat-state.json", "{{damaged");

    saveRepoChatState("/repos/alpha", { activeChatId: "c1" });

    expect(readRepoChatState("/repos/alpha")).toEqual({ activeChatId: "c1" });
    expectKept(home, "repo-chat-state.json", "{{damaged");
  });

  it("step checkpoints keep the damaged list and record the new step", () => {
    damage(home, "step-checkpoints.json", "[[bad");

    recordStepCheckpoint(join(home, "repo"), "edit", "a.ts");

    expect(listStepCheckpoints()).toHaveLength(1);
    expectKept(home, "step-checkpoints.json", "[[bad");
  });

  it("the harness scores keep the damaged file and count the new run", () => {
    // Not the default path: under Vitest the default harness file is deliberately never read or written.
    const bench = join(home, "bench");
    damage(bench, "harness.json", "{{nope");
    const file = join(bench, "harness.json");

    expect(recordHarnessScore("venice/x", true, 2, 0.01, file).runs).toBe(1);
    expect(readHarnessScores(file)["venice/x"]?.runs).toBe(1);
    expectKept(bench, "harness.json", "{{nope");
  });
});
