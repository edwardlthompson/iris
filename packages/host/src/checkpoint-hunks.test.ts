import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listRewindHunks, revertRewindHunk, splitRewindHunks } from "./checkpoints.js";

const git = (cwd: string, args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim();

const SAMPLE = [
  "diff --git a/a.txt b/a.txt",
  "index 1111111..2222222 100644",
  "--- a/a.txt",
  "+++ b/a.txt",
  "@@ -1,3 +1,3 @@",
  " one",
  "-two",
  "+TWO",
  " three",
  "@@ -10,2 +10,2 @@",
  " ten",
  "-eleven",
  "+ELEVEN",
  "diff --git a/new.txt b/new.txt",
  "new file mode 100644",
  "index 0000000..3333333",
  "--- /dev/null",
  "+++ b/new.txt",
  "@@ -0,0 +1 @@",
  "+hello",
  "diff --git a/pic.png b/pic.png",
  "index 4444444..5555555 100644",
  "Binary files a/pic.png and b/pic.png differ",
  "",
].join("\n");

describe("per-hunk revert (STR-05, RH-1)", () => {
  it("cuts a diff into one patch per hunk of modified text files only", () => {
    const hunks = splitRewindHunks(SAMPLE);
    expect(hunks.map((h) => [h.path, h.index])).toEqual([
      ["a.txt", 1],
      ["a.txt", 2],
    ]);
    expect(hunks[0]).toMatchObject({ added: 1, removed: 1, header: "@@ -1,3 +1,3 @@" });
    expect(
      hunks[0]?.patch.startsWith(
        "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,3 +1,3 @@\n",
      ),
    ).toBe(true);
    expect(hunks[0]?.patch.endsWith("\n")).toBe(true);
    expect(hunks[1]?.patch).not.toContain("-two");
  });

  describe("in a real repository", () => {
    let repo: string;
    let head: string;
    // Windows checks text out with CRLF; compare line content, not line endings.
    const readReadme = (): string =>
      readFileSync(join(repo, "README.md"), "utf8").replace(/\r\n/g, "\n");
    // The fingerprint the phone sends back with a revert: it must match the hunk the user was shown.
    const fingerprintOf = async (index: number): Promise<string> =>
      (await listRewindHunks(repo, head)).hunks.find((h) => h.index === index)?.fingerprint ?? "";

    beforeEach(() => {
      repo = mkdtempSync(join(tmpdir(), "iris-hunks-"));
      git(repo, ["init", "-q"]);
      git(repo, ["config", "user.name", "Iris Test"]);
      git(repo, ["config", "user.email", "iris-test@example.invalid"]);
      const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
      writeFileSync(join(repo, "README.md"), `${lines.join("\n")}\n`, "utf8");
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-q", "-m", "base"]);
      head = git(repo, ["rev-parse", "HEAD"]);
      // Two edits far apart, so they are two separate hunks against the checkpoint (HEAD).
      writeFileSync(
        join(repo, "README.md"),
        readReadme()
          .replace("line 2\n", "LINE 2 CHANGED\n")
          .replace("line 28\n", "LINE 28 CHANGED\n"),
        "utf8",
      );
    });

    afterEach(() => {
      rmSync(repo, { recursive: true, force: true });
    });

    it("lists the two hunks against the checkpoint", async () => {
      const listed = await listRewindHunks(repo, head);
      expect(listed.total).toBe(2);
      expect(listed.hunks.map((h) => [h.path, h.index, h.added, h.removed])).toEqual([
        ["README.md", 1, 1, 1],
        ["README.md", 2, 1, 1],
      ]);
      // Each hunk carries a fingerprint of its own patch, and the two hunks differ.
      for (const h of listed.hunks) expect(h.fingerprint).toMatch(/^[0-9a-f]{16}$/);
      expect(listed.hunks[0]?.fingerprint).not.toBe(listed.hunks[1]?.fingerprint);
    });

    it("does not change anything without confirm", async () => {
      const res = await revertRewindHunk(repo, head, {
        path: "README.md",
        index: 2,
        fingerprint: await fingerprintOf(2),
      });
      expect(res.ok).toBe(false);
      expect(res.needsConfirm).toBe(true);
      expect(readReadme()).toContain("LINE 28 CHANGED");
    });

    it("reverts only the chosen hunk and keeps the tracked edits under a recovery ref", async () => {
      const res = await revertRewindHunk(repo, head, {
        path: "README.md",
        index: 2,
        fingerprint: await fingerprintOf(2),
        confirm: true,
      });
      expect(res.ok).toBe(true);
      expect(res.recoveryRef).toMatch(/^refs\/iris\/recovery\/\d+-[0-9a-f]{8}$/);
      const text = readReadme();
      expect(text).toContain("line 28\n");
      expect(text).not.toContain("LINE 28 CHANGED");
      expect(text).toContain("LINE 2 CHANGED");
      // The discarded edit is still in the recovery ref, so nothing is lost.
      const kept = git(repo, ["show", `${res.recoveryRef}:README.md`]);
      expect(kept).toContain("LINE 28 CHANGED");
      expect(git(repo, ["for-each-ref", "refs/iris/recovery", "--format=%(refname)"])).toContain(
        res.recoveryRef ?? "",
      );
      // The list now shows only the hunk that was kept.
      const after = await listRewindHunks(repo, head);
      expect(after.hunks.map((h) => h.index)).toEqual([1]);
    });

    it("refuses a hunk index that is not in the diff, and changes nothing", async () => {
      const res = await revertRewindHunk(repo, head, {
        path: "README.md",
        index: 9,
        confirm: true,
      });
      expect(res.ok).toBe(false);
      expect(res.message).toMatch(/not in the current diff/);
      expect(readReadme()).toContain("LINE 28 CHANGED");
    });

    it("refuses a stale fingerprint, so a hunk the user did not see is never discarded", async () => {
      const stale = await fingerprintOf(2);
      // The agent edits hunk 2 after the list was shown, so index 2 now holds different text.
      writeFileSync(
        join(repo, "README.md"),
        readReadme().replace("LINE 28 CHANGED", "LINE 28 EDITED LATER"),
        "utf8",
      );
      const res = await revertRewindHunk(repo, head, {
        path: "README.md",
        index: 2,
        fingerprint: stale,
        confirm: true,
      });
      expect(res.ok).toBe(false);
      expect(res.message).toMatch(/moved since you opened the list/);
      expect(readReadme()).toContain("LINE 28 EDITED LATER");
    });

    it("refuses a fingerprint sent with an index that now points at another hunk, and changes neither", async () => {
      // Hunk 2's fingerprint sent with index 1 must not revert hunk 1.
      const res = await revertRewindHunk(repo, head, {
        path: "README.md",
        index: 1,
        fingerprint: await fingerprintOf(2),
        confirm: true,
      });
      expect(res.ok).toBe(false);
      expect(readReadme()).toContain("LINE 2 CHANGED");
      expect(readReadme()).toContain("LINE 28 CHANGED");
    });

    it("refuses a file that has no hunk in the diff, and changes nothing", async () => {
      writeFileSync(join(repo, "other.txt"), "untouched\n", "utf8");
      git(repo, ["add", "other.txt"]);
      const res = await revertRewindHunk(repo, head, {
        path: "other.txt",
        index: 1,
        confirm: true,
      });
      expect(res.ok).toBe(false);
      expect(readReadme()).toContain("LINE 2 CHANGED");
    });
  });
});
