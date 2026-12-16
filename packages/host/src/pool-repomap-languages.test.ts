import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildRepoMap } from "./pool-repomap.js";

describe("repo map for Go and Rust (A-008)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-repomap-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Writes the files and stages them, so `git ls-files` lists them the way the repo map reads a repo. */
  function repo(files: Record<string, string>): void {
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(join(dir, dirname(rel)), { recursive: true });
      writeFileSync(join(dir, rel), text, "utf8");
    }
    execFileSync("git", ["add", "."], { cwd: dir, windowsHide: true });
  }

  it("lists the exported Go types and functions in order, and skips unexported ones", async () => {
    repo({
      "server/main.go":
        'package main\n\nimport "fmt"\n\ntype Server struct{}\n\nfunc (s *Server) Start() error { return nil }\n\nfunc Run() {}\n\nfunc helper() {}\n',
    });
    const map = await buildRepoMap(dir, 10);
    expect(map).toContain("server/main.go: Server, Start, Run");
    expect(map).not.toContain("helper");
  });

  it("lists the public top-level Rust items, and skips private items and impl methods", async () => {
    repo({
      "src/lib.rs":
        "pub struct Store {}\n\nimpl Store {\n    pub fn size(&self) -> usize { 0 }\n}\n\npub fn open() -> Store { Store {} }\n\nfn private() {}\n",
    });
    const map = await buildRepoMap(dir, 10);
    expect(map).toContain("src/lib.rs: Store, open");
    expect(map).not.toContain("private");
    expect(map).not.toContain("size");
  });

  it("keeps the Python map as it was: public defs and classes only", async () => {
    repo({ "pkg/util.py": "def load():\n    pass\n\ndef _hidden():\n    pass\n" });
    const map = await buildRepoMap(dir, 10);
    expect(map).toContain("pkg/util.py: load");
    expect(map).not.toContain("_hidden");
  });
});
