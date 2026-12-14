import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { externalWriteBlock, resolveCatalogRepo, type ResolvedRepo } from "./cross-repo.js";
import { remoteCacheDir } from "./repo-catalog.js";
import { setLockedRepo } from "./workspace-lock.js";

describe("Cross-repo read-only browsing", () => {
  it("resolves sibling checkouts (such as Argus) as external and blocks unknown paths", async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), "iris-xrepo-")));
    const irisHome = join(base, ".iris");
    const mainRepo = join(base, "Iris");
    const argusRepo = join(base, "Argus");
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = irisHome;
    try {
      mkdirSync(irisHome, { recursive: true });
      mkdirSync(mainRepo, { recursive: true });
      mkdirSync(argusRepo, { recursive: true });
      execFileSync("git", ["init"], { cwd: mainRepo, windowsHide: true });
      execFileSync("git", ["init"], { cwd: argusRepo, windowsHide: true });
      const lock = setLockedRepo(mainRepo);
      const local = await resolveCatalogRepo(undefined, lock.path);
      expect(local.external).toBe(false);
      const ext = await resolveCatalogRepo("Argus", lock.path);
      expect(ext.external).toBe(true);
      expect(ext.root.toLowerCase()).toBe(argusRepo.toLowerCase());
      const unknown = await resolveCatalogRepo("NotARepoXYZ", lock.path);
      expect(unknown.error).toContain("not found");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("reads any local git checkout by absolute path, read-only, and refuses a plain folder", async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), "iris-abs-")));
    const irisHome = join(base, ".iris");
    const mainRepo = join(base, "Iris");
    const farRepo = join(base, "elsewhere", "Continuum");
    const plain = join(base, "plain");
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = irisHome;
    try {
      mkdirSync(irisHome, { recursive: true });
      mkdirSync(mainRepo, { recursive: true });
      mkdirSync(farRepo, { recursive: true });
      mkdirSync(plain, { recursive: true });
      execFileSync("git", ["init"], { cwd: mainRepo, windowsHide: true });
      execFileSync("git", ["init"], { cwd: farRepo, windowsHide: true });
      const lock = setLockedRepo(mainRepo);
      const far = await resolveCatalogRepo(farRepo, lock.path);
      expect(far.error).toBeUndefined();
      expect(far.external).toBe(true);
      expect(far.root.split("\\").join("/").toLowerCase()).toBe(
        farRepo.split("\\").join("/").toLowerCase(),
      );
      const self = await resolveCatalogRepo(mainRepo, lock.path);
      expect(self.external).toBe(false);
      const notRepo = await resolveCatalogRepo(plain, lock.path);
      expect(notRepo.error).toContain("not found");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("puts a GitHub clone in the read-only cache, never under a repo folder", () => {
    const dir = remoteCacheDir("someone/Continuum Calendar", "C:/iris-home");
    expect(dir.split("\\").join("/")).toBe(
      "C:/iris-home/remote-repos/someone__Continuum__Calendar",
    );
  });

  it("resolves the locked repo's name to its own folder when the bot works in another repo", async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), "iris-pinned-")));
    const irisHome = join(base, ".iris");
    const mainRepo = join(base, "Iris");
    const pinnedRepo = join(base, "Pinned");
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = irisHome;
    try {
      mkdirSync(irisHome, { recursive: true });
      mkdirSync(mainRepo, { recursive: true });
      mkdirSync(pinnedRepo, { recursive: true });
      execFileSync("git", ["init"], { cwd: mainRepo, windowsHide: true });
      execFileSync("git", ["init"], { cwd: pinnedRepo, windowsHide: true });
      setLockedRepo(mainRepo);
      // A bot pinned to Pinned asks for the locked repo by name: that is Iris's folder, and it is another repo here.
      const toLock = await resolveCatalogRepo("Iris", pinnedRepo);
      expect(resolve(toLock.root).toLowerCase()).toBe(resolve(mainRepo).toLowerCase());
      expect(toLock.external).toBe(true);
      // Its own pinned folder is still its own repo, not an external one.
      const own = await resolveCatalogRepo(pinnedRepo, pinnedRepo);
      expect(resolve(own.root).toLowerCase()).toBe(resolve(pinnedRepo).toLowerCase());
      expect(own.external).toBe(false);
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe("externalWriteBlock: which edits to another repo are refused", () => {
  const other = (over: Partial<ResolvedRepo> = {}): ResolvedRepo => ({
    root: "C:/repos/Argus",
    name: "Argus",
    external: true,
    ...over,
  });

  it("never blocks an edit to the folder the turn works in", () => {
    const own: ResolvedRepo = { root: "C:/repos/Iris", name: "Iris", external: false };
    expect(externalWriteBlock(own, "editing", "a.ts", false)).toBeNull();
  });

  it("refuses an edit to another local checkout unless the bot may edit other repos", () => {
    const refused = externalWriteBlock(other(), "editing", "app.ts", false);
    expect(refused).toContain('Permission denied: editing "app.ts" in repo "Argus"');
    expect(refused).toContain("unless the owner allows edits to them for this bot");
    expect(externalWriteBlock(other(), "writing", "app.ts", true)).toBeNull();
  });

  it("refuses a GitHub copy made for reading, even when the bot may edit other repos", () => {
    const copy = externalWriteBlock(other({ remote: true }), "deleting", "app.ts", true);
    expect(copy).toContain('Permission denied: deleting "app.ts" in repo "Argus"');
    expect(copy).toContain("read-only GitHub copy");
  });
});
