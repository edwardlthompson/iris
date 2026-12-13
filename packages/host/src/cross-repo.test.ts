import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveCatalogRepo } from "./cross-repo.js";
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
});
