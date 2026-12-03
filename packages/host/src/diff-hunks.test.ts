import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getRepoHunks, parseUnifiedDiff, revertRepoHunk } from "./diff-hunks.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      /* Windows git child may release handle asynchronously */
    }
  }
});

function read(dir: string): string {
  return readFileSync(join(dir, "a.txt"), "utf8").replace(/\r\n/g, "\n");
}

function repoWith(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-hunks-"));
  dirs.push(dir);
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  git("init");
  writeFileSync(join(dir, "a.txt"), content, "utf8");
  git("add", ".");
  git(
    "-c",
    "user.email=t@example.com",
    "-c",
    "user.name=t",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    "init",
  );
  return dir;
}

const base = Array.from({ length: 30 }, (_, i) => `line${i + 1}`).join("\n") + "\n";
const edited = base.replace("line2\n", "LINE2\n").replace("line28\n", "LINE28\n");

describe("diff hunks", () => {
  it("parses a unified diff into files and hunks", () => {
    const diff =
      "diff --git a/x.ts b/x.ts\nindex 1..2 100644\n--- a/x.ts\n+++ b/x.ts\n@@ -1,2 +1,2 @@\n-a\n+b\n c\n@@ -9,1 +9,2 @@\n z\n+y\n";
    const files = parseUnifiedDiff(diff);
    expect(files).toHaveLength(1);
    expect(files[0]!.path).toBe("x.ts");
    expect(files[0]!.hunks).toHaveLength(2);
    expect(files[0]!.hunks[1]!.body).toEqual([" z", "+y"]);
  });

  it("lists one card per hunk with counts", async () => {
    const repo = repoWith(base);
    writeFileSync(join(repo, "a.txt"), edited, "utf8");
    const hunks = await getRepoHunks(repo);
    expect(hunks).toHaveLength(2);
    expect(hunks[0]).toMatchObject({ path: "a.txt", index: 0, added: 1, removed: 1 });
    expect(hunks[0]!.id).not.toBe(hunks[1]!.id);
  }, 30_000);

  it("reverts only the chosen hunk", async () => {
    const repo = repoWith(base);
    writeFileSync(join(repo, "a.txt"), edited, "utf8");
    const [first] = await getRepoHunks(repo);
    const res = await revertRepoHunk("a.txt", first!.id, repo);
    expect(res.ok).toBe(true);
    const now = read(repo);
    expect(now).toContain("line2\n");
    expect(now).toContain("LINE28\n");
    expect(await getRepoHunks(repo)).toHaveLength(1);
  }, 30_000);

  it("rejects a stale id and an unsafe path", async () => {
    const repo = repoWith(base);
    writeFileSync(join(repo, "a.txt"), edited, "utf8");
    expect((await revertRepoHunk("a.txt", "deadbeef00", repo)).ok).toBe(false);
    expect((await revertRepoHunk("../x", "deadbeef00", repo)).ok).toBe(false);
    expect(read(repo)).toBe(edited);
  }, 30_000);
});
