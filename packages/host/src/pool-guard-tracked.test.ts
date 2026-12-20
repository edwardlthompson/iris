import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { protectedNames } from "./pool-guard-tracked.js";

const dirs: string[] = [];

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-tracked-"));
  dirs.push(dir);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "DesktopApp.kt"), "x");
  writeFileSync(join(dir, ".gitignore"), "ignored.kt\n");
  execFileSync("git", ["add", "."], { cwd: dir });
  // Untracked but not ignored: an AetherFeed round file that nothing has committed yet.
  writeFileSync(join(dir, "DesktopEpisodeSourceTest.kt"), "y");
  writeFileSync(join(dir, "ignored.kt"), "z");
  // Scratch output from a build wrapper: not protected.
  writeFileSync(join(dir, "scratch.txt"), "w");
  return dir;
}

afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("protectedNames", () => {
  it("protects tracked and untracked-but-not-ignored source files, in lower case", async () => {
    const names = await protectedNames(makeRepo());
    expect(names.has("desktopapp.kt")).toBe(true);
    expect(names.has("desktopepisodesourcetest.kt")).toBe(true);
  });

  it("protects the whole repo when the work folder is one of its subfolders", async () => {
    const dir = makeRepo();
    const names = await protectedNames(join(dir, "src"));
    expect(names.has("desktopepisodesourcetest.kt")).toBe(true);
    expect(names.has("desktopapp.kt")).toBe(true);
  });

  it("leaves out ignored files and scratch output", async () => {
    const names = await protectedNames(makeRepo());
    expect(names.has("ignored.kt")).toBe(false);
    expect(names.has("scratch.txt")).toBe(false);
  });

  it("returns an empty set outside a git repository", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-notgit-"));
    dirs.push(dir);
    expect((await protectedNames(dir)).size).toBe(0);
  });
});
