import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  listClaudeConversations,
  readClaudeThreadEvents,
  readClaudeUnifiedEvents,
} from "./sources-claude-iris.js";

let root: string;
let previous: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-claude-"));
  previous = process.env.CLAUDE_PROJECTS_DIR;
  process.env.CLAUDE_PROJECTS_DIR = root;
});

afterEach(() => {
  if (previous === undefined) delete process.env.CLAUDE_PROJECTS_DIR;
  else process.env.CLAUDE_PROJECTS_DIR = previous;
  rmSync(root, { recursive: true, force: true });
});

/** One transcript line, written the way Claude Code writes it. */
function line(entrypoint: string | null, text: string): string {
  return JSON.stringify({
    type: "user",
    timestamp: "2026-11-29T10:00:00.000Z",
    ...(entrypoint ? { entrypoint } : {}),
    message: { role: "user", content: text },
  });
}

/** Writes a transcript and sets its age, so each test decides which one is newest. */
function transcript(project: string, name: string, lines: string[], ageSeconds: number): void {
  const dir = join(root, project);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.jsonl`);
  writeFileSync(file, `${lines.join("\n")}\n`);
  const when = new Date(Date.now() - ageSeconds * 1000);
  utimesSync(file, when, when);
}

const texts = (events: { t: string }[]): string[] => events.map((e) => e.t);

describe("Claude transcripts shown in the phone chat", () => {
  it("leaves out sessions the Claude desktop app wrote", () => {
    transcript("desk", "s1", [line("claude-desktop", "desktop question")], 10);
    transcript("iris", "s2", [line("sdk-cli", "iris question")], 20);
    expect(texts(readClaudeUnifiedEvents())).toEqual(["iris question"]);
  });

  it("finds Iris's own run when the newest transcripts are desktop sessions", () => {
    transcript("iris", "older", [line("sdk-cli", "iris question")], 600);
    transcript("desk", "newer-1", [line("claude-desktop", "desktop one")], 10);
    transcript("desk", "newer-2", [line("claude-desktop", "desktop two")], 20);
    expect(texts(readClaudeUnifiedEvents(1))).toEqual(["iris question"]);
  });

  it("lists only Iris conversations", () => {
    transcript("desk", "s1", [line("claude-desktop", "desktop question")], 10);
    transcript("iris", "s2", [line("sdk-cli", "iris question")], 20);
    expect(listClaudeConversations().map((c) => c.id)).toEqual(["claude:iris/s2"]);
  });

  it("opens no desktop conversation by id", () => {
    transcript("desk", "s1", [line("claude-desktop", "desktop question")], 10);
    expect(readClaudeThreadEvents("claude:desk/s1").events).toEqual([]);
  });

  it("finds the entrypoint after a first line that is very long", () => {
    const longFirst = JSON.stringify({ type: "summary", summary: "x".repeat(150_000) });
    transcript("desk", "s1", [longFirst, line("claude-desktop", "desktop question")], 10);
    transcript("iris", "s2", [line("sdk-cli", "iris question")], 20);
    expect(texts(readClaudeUnifiedEvents())).toEqual(["iris question"]);
  });

  it("keeps a transcript that names no entrypoint", () => {
    transcript("old", "s1", [line(null, "old question")], 10);
    expect(texts(readClaudeUnifiedEvents())).toEqual(["old question"]);
  });
});
