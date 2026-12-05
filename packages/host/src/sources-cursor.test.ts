import { mkdirSync, mkdtempSync, rmSync, writeFileSync, type PathLike } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCursorUnifiedEvents } from "./sources-cursor.js";

// Reproduces the Windows failure that took the host down (UNKNOWN, errno -4094) for one
// Cursor folder and one transcript file. Every other path still goes to the real file system.
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const fail = (path: PathLike, syscall: string): never => {
    throw Object.assign(new Error(`UNKNOWN: unknown error, ${syscall} '${String(path)}'`), {
      errno: -4094,
      code: "UNKNOWN",
      syscall,
      path: String(path),
    });
  };
  return {
    ...actual,
    readdirSync: ((path: PathLike, options?: unknown) =>
      String(path).includes("unlistable-folder")
        ? fail(path, "scandir")
        : (actual.readdirSync as (p: PathLike, o?: unknown) => unknown)(
            path,
            options,
          )) as unknown as typeof actual.readdirSync,
    readFileSync: ((path: PathLike, options?: unknown) =>
      String(path).includes("unreadable.jsonl")
        ? fail(path, "read")
        : (actual.readFileSync as (p: PathLike, o?: unknown) => unknown)(
            path,
            options,
          )) as unknown as typeof actual.readFileSync,
  };
});

const PROJECT = "c-Users-edwar-Demo";
let base = "";

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "iris-cursor-"));
  process.env.CURSOR_PROJECTS_DIR = base;
});

afterEach(() => {
  delete process.env.CURSOR_PROJECTS_DIR;
  rmSync(base, { recursive: true, force: true });
});

function writeTranscript(folder: string, file: string, text: string): void {
  const dir = join(base, PROJECT, "agent-transcripts", folder);
  mkdirSync(dir, { recursive: true });
  const line = { role: "user", message: { content: [{ type: "text", text }] } };
  writeFileSync(join(dir, file), `${JSON.stringify(line)}\n`);
}

function shownTexts(): string[] {
  return readCursorUnifiedEvents().map((e) => e.t);
}

describe("readCursorUnifiedEvents with unreadable Cursor folders", () => {
  it("skips a transcript folder that cannot be listed instead of throwing", () => {
    writeTranscript("readable-chat", "readable-chat.jsonl", "still visible");
    mkdirSync(join(base, PROJECT, "agent-transcripts", "unlistable-folder"), {
      recursive: true,
    });

    expect(shownTexts()).toContain("still visible");
  });

  it("skips a project whose transcripts folder cannot be listed", () => {
    writeTranscript("readable-chat", "readable-chat.jsonl", "still visible");
    mkdirSync(join(base, "unlistable-folder", "agent-transcripts"), { recursive: true });

    expect(shownTexts()).toContain("still visible");
  });

  it("skips a transcript that cannot be read and keeps the others", () => {
    writeTranscript("mixed-chat", "good.jsonl", "good transcript");
    writeTranscript("mixed-chat", "unreadable.jsonl", "never shown");

    const shown = shownTexts();

    expect(shown).toContain("good transcript");
    expect(shown).not.toContain("never shown");
  });
});
