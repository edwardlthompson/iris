import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createCheckpoint, listCheckpoints, rewindToCheckpoint } from "./checkpoints.js";
import { detectFastVerifyCommand } from "./pool-verify.js";
import { webFetchUrl } from "./pool-web.js";
import { withTempWorktree } from "./pool-worktree.js";
import { appendRepoMemory, readRepoMemory } from "./repo-memory.js";

const dirs: string[] = [];
const savedHome = process.env.IRIS_HOME;

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function initTempGitRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-git-feat-"));
  dirs.push(dir);
  execFileSync("git", ["init"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "test@iris.local"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "Iris Test"], { cwd: dir, stdio: "ignore" });
  writeFileSync(join(dir, "a.txt"), "v1\n", "utf8");
  execFileSync("git", ["add", "a.txt"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "init"], { cwd: dir, stdio: "ignore" });
  return dir;
}

describe("Iris first-class agent features", () => {
  it("creates checkpoints and rewinds tracked changes cleanly", async () => {
    const home = mkdtempSync(join(tmpdir(), "iris-home-cp-"));
    dirs.push(home);
    process.env.IRIS_HOME = home;
    const repo = initTempGitRepo();

    const cp = await createCheckpoint("before edit", repo);
    expect(cp).not.toBeNull();
    expect(listCheckpoints(repo).length).toBe(1);

    writeFileSync(join(repo, "a.txt"), "bad edit\n", "utf8");
    const rew = await rewindToCheckpoint(cp!.id, repo);
    expect(rew.ok).toBe(true);
    expect(readFileSync(join(repo, "a.txt"), "utf8").trim()).toBe("v1");
  });

  it("isolates edits in a temporary git worktree and returns the diff", async () => {
    const repo = initTempGitRepo();
    const out = await withTempWorktree(async (wtPath) => {
      writeFileSync(join(wtPath, "a.txt"), "from worktree\n", "utf8");
      return "done";
    }, repo);
    expect(out.result).toBe("done");
    expect(out.diff).toContain("+from worktree");
    expect(readFileSync(join(repo, "a.txt"), "utf8")).toBe("v1\n");
  });

  it("persists cross-agent project memory per repo", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-home-mem-"));
    dirs.push(home);
    process.env.IRIS_HOME = home;
    const repo = mkdtempSync(join(tmpdir(), "iris-repo-mem-"));
    dirs.push(repo);

    expect(readRepoMemory(repo)).toBe("");
    appendRepoMemory("Always run pnpm typecheck before commit", repo);
    expect(readRepoMemory(repo)).toContain("Always run pnpm typecheck before commit");
  });

  it("blocks private/localhost URLs in webFetchUrl and strips HTML tags", async () => {
    expect(await webFetchUrl("http://127.0.0.1:4000/v1/models")).toMatch(/Rejected/);
    expect(await webFetchUrl("http://localhost:7842")).toMatch(/Rejected/);
    const ok = await webFetchUrl(
      "https://docs.example.com/guide",
      async () =>
        new Response(
          "<html><script>evil()</script><body><h1>Hello</h1><p>World</p></body></html>",
          {
            status: 200,
            headers: { "content-type": "text/html" },
          },
        ),
    );
    expect(ok).toBe("Hello World");
  });

  it("detects fast verification commands for modified code files", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-ver-"));
    dirs.push(dir);
    writeFileSync(join(dir, "package.json"), "{}", "utf8");
    expect(detectFastVerifyCommand(["src/foo.ts"], dir)).toBe("pnpm typecheck");
    expect(detectFastVerifyCommand(["README.md"], dir)).toBeNull();
  });
});
