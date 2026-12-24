import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeLockedFile } from "./pool-tools.js";

// Rule R-08 (docs/IRIS_RULES.md): an overwrite keeps the exact bytes it is about to replace under IRIS_HOME, and an
// overwrite whose copy cannot be kept is refused. The Continuum run lost the original text of updater.rs this way:
// the file itself was the only copy, and the rewrite replaced it.

const savedHome = process.env.IRIS_HOME;
let home: string;
let repo: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-backup-home-"));
  repo = mkdtempSync(join(tmpdir(), "iris-backup-repo-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  rmSync(repo, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** Every file kept by the overwrite guard, as full paths. */
function keptCopies(): string[] {
  const dir = join(home, "write-backups");
  return existsSync(dir) ? readdirSync(dir).map((name) => join(dir, name)) : [];
}

describe("an overwrite keeps the bytes it replaces (R-08)", () => {
  it("keeps the exact previous bytes, CRLF included, before writing the new content", async () => {
    const original = Buffer.from("line one\r\nline two\r\n", "utf8");
    writeFileSync(join(repo, "notes.txt"), original);

    const result = await writeLockedFile("notes.txt", "replaced\n", repo);

    expect(result.startsWith("Wrote notes.txt")).toBe(true);
    expect(readFileSync(join(repo, "notes.txt"), "utf8")).toBe("replaced\n");
    const kept = keptCopies();
    expect(kept).toHaveLength(1);
    expect(readFileSync(kept[0]!).equals(original)).toBe(true);
    expect(result).toContain("Previous content kept at");
  });

  it("refuses the overwrite, and leaves the file as it was, when the copy cannot be kept", async () => {
    writeFileSync(join(repo, "notes.md"), "keep me\n");
    // A regular file sits where the backup folder would be created, so the copy cannot be written.
    const blocker = join(home, "blocker");
    writeFileSync(blocker, "not a folder");
    process.env.IRIS_HOME = join(blocker, "home");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await writeLockedFile("notes.md", "replaced\n", repo);

      expect(result).toMatch(/^Rejected: could not keep a copy of notes\.md/);
      expect(readFileSync(join(repo, "notes.md"), "utf8")).toBe("keep me\n");
      expect(log.mock.calls.flat().join(" ")).toMatch(/could not keep a copy of notes\.md/);
    } finally {
      log.mockRestore();
    }
  });

  it("keeps no copy for a file that did not exist before", async () => {
    const result = await writeLockedFile("fresh/new.txt", "hello\n", repo);

    expect(result.startsWith("Wrote fresh/new.txt")).toBe(true);
    expect(keptCopies()).toEqual([]);
  });

  it("keeps no copy when the content is unchanged, and writes nothing", async () => {
    writeFileSync(join(repo, "same.txt"), "same\n");

    const result = await writeLockedFile("same.txt", "same\n", repo);

    expect(result).toMatch(/^Rejected: no change/);
    expect(keptCopies()).toEqual([]);
  });

  it("keeps the newest 20 copies of each file, drops older ones, and leaves other files' copies alone", async () => {
    writeFileSync(join(repo, "busy.txt"), "version 0\n");
    writeFileSync(join(repo, "other.txt"), "other before\n");
    await writeLockedFile("other.txt", "other after\n", repo);
    for (let i = 1; i <= 22; i += 1) {
      await writeLockedFile("busy.txt", `version ${i}\n`, repo);
    }

    const busy = keptCopies()
      .filter((path) => path.endsWith("-busy.txt"))
      .sort();
    expect(busy).toHaveLength(20);
    expect(keptCopies().filter((path) => path.endsWith("-other.txt"))).toHaveLength(1);
    // The newest kept copy holds what the last overwrite replaced: version 21.
    expect(readFileSync(busy[busy.length - 1]!, "utf8")).toBe("version 21\n");
  });
});
