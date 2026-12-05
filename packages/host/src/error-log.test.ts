import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  errorLogFile,
  hostErrorEntry,
  phoneErrorEntry,
  readRecentErrors,
  recordError,
} from "./error-log.js";

let home = "";

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "iris-errors-"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

describe("the local error log", () => {
  it("writes a redacted phone entry and reads it back", async () => {
    const token = `ghp_${"c".repeat(36)}`;
    const entry = phoneErrorEntry(
      {
        message: `boom at C:\\Users\\Ada\\x.ts with ${token}`,
        stack: "at C:\\Users\\Ada\\x.ts:3",
        where: "boot.js",
        kind: "crash",
        version: "1.2.3",
        platform: "Win32",
        description: "I tapped Save",
      },
      home,
      new Date("2026-01-02T03:04:05Z"),
    );
    expect(recordError(entry, home)).toBe(true);

    const [saved] = readRecentErrors(5, home);
    expect(saved).toMatchObject({
      ts: "2026-01-02T03:04:05.000Z",
      source: "phone",
      kind: "crash",
      where: "boot.js",
      version: "1.2.3",
      description: "I tapped Save",
    });
    expect(saved?.message).not.toContain("Ada");
    expect(saved?.message).not.toContain(token);
    expect(await readFile(errorLogFile(home), "utf8")).not.toContain("Ada");
  });

  it("returns the newest entries first and honours the limit", () => {
    for (const text of ["one", "two", "three"])
      recordError(hostErrorEntry(new Error(text), "test", home), home);
    expect(readRecentErrors(2, home).map((e) => e.message)).toEqual(["three", "two"]);
  });

  it("skips a damaged line instead of failing", async () => {
    recordError(hostErrorEntry(new Error("good"), "test", home), home);
    await appendFile(errorLogFile(home), "{not json\n", "utf8");
    expect(readRecentErrors(5, home).map((e) => e.message)).toEqual(["good"]);
  });

  it("trims a long log to its newest entries", async () => {
    for (let i = 0; i < 520; i++)
      recordError(hostErrorEntry(new Error(`n${i}`), "test", home), home);
    const lines = (await readFile(errorLogFile(home), "utf8")).split("\n").filter(Boolean);
    expect(lines.length).toBeLessThanOrEqual(500);
    expect(lines.length).toBeGreaterThanOrEqual(300);
    expect(readRecentErrors(1, home)[0]?.message).toBe("n519");
  });

  it("never throws when the folder cannot be written", async () => {
    const blocker = join(home, "not-a-folder");
    await writeFile(blocker, "x", "utf8");
    expect(recordError(hostErrorEntry(new Error("x"), "test", blocker), blocker)).toBe(false);
  });

  it("rejects a payload with no message", () => {
    expect(phoneErrorEntry({ message: "   " }, home)).toBeNull();
    expect(phoneErrorEntry("text", home)).toBeNull();
  });

  it("records a host crash with its message and stack", () => {
    const entry = hostErrorEntry(new Error("disk gone"), "uncaughtException", home);
    expect(entry).toMatchObject({
      source: "host",
      kind: "crash",
      message: "disk gone",
      where: "uncaughtException",
    });
    expect(entry.stack).toContain("disk gone");
  });
});
