import fsp from "node:fs/promises";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteLockedFile, editLockedFileEdits } from "./pool-agent-tools.js";
import { writeLockedFile } from "./pool-tools.js";

const dirs: string[] = [];
const repo = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "iris-write-retry-"));
  dirs.push(dir);
  writeFileSync(join(dir, "a.txt"), "hello\n");
  return dir;
};

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** Makes the next `count` calls of one fs/promises function fail the way a locked file does, then lets it work. */
function lockFor(
  name: "writeFile" | "appendFile" | "unlink" | "readFile",
  count: number,
  code = "EBUSY",
) {
  const real = fsp[name] as (...args: unknown[]) => Promise<unknown>;
  let left = count;
  let calls = 0;
  vi.spyOn(fsp, name as "writeFile").mockImplementation((async (...args: unknown[]) => {
    calls += 1;
    if (left > 0) {
      left -= 1;
      throw Object.assign(
        new Error(`${code}: resource busy or locked, open '${String(args[0])}'`),
        { code },
      );
    }
    return real(...args);
  }) as never);
  // The tools import the functions by name, so the named bindings have to follow the spy.
  syncBuiltinESMExports();
  return { calls: () => calls };
}

describe("a file that is locked for a moment", () => {
  it("write_file waits and writes it", async () => {
    const dir = repo();
    const lock = lockFor("writeFile", 1);
    const out = await writeLockedFile("b.txt", "fresh\n", dir);
    expect(out).toContain("Wrote b.txt");
    expect(readFileSync(join(dir, "b.txt"), "utf8")).toBe("fresh\n");
    expect(lock.calls()).toBeGreaterThanOrEqual(2);
  });

  it("write_file in append mode waits and appends", async () => {
    const dir = repo();
    lockFor("appendFile", 2);
    const out = await writeLockedFile("a.txt", "more\n", dir, "append");
    expect(out).toContain("Appended");
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("hello\nmore\n");
  });

  it("edit_file waits and edits it", async () => {
    const dir = repo();
    lockFor("writeFile", 1);
    const out = await editLockedFileEdits("a.txt", [{ target: "hello", replacement: "bye" }], dir);
    expect(out).toContain("Edited a.txt (1 replacement).");
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("bye\n");
  });

  it("edit_file waits for a locked read too", async () => {
    const dir = repo();
    lockFor("readFile", 1);
    const out = await editLockedFileEdits("a.txt", [{ target: "hello", replacement: "bye" }], dir);
    expect(out).toContain("Edited a.txt (1 replacement).");
  });

  it("delete_file waits and deletes it", async () => {
    const dir = repo();
    lockFor("unlink", 1);
    expect(await deleteLockedFile("a.txt", dir)).toBe("Deleted a.txt");
  });

  it("a file that stays locked still fails, with the real reason, after the last try", async () => {
    const dir = repo();
    const lock = lockFor("writeFile", 99);
    const out = await writeLockedFile("b.txt", "fresh\n", dir);
    expect(out).toMatch(/^Write failed: EBUSY/);
    expect(lock.calls()).toBe(4);
  });

  it("an error that will not clear is reported at once, without trying again", async () => {
    const dir = repo();
    const lock = lockFor("writeFile", 99, "ENOSPC");
    const out = await writeLockedFile("b.txt", "fresh\n", dir);
    expect(out).toMatch(/^Write failed: ENOSPC/);
    expect(lock.calls()).toBe(1);
  });
});
