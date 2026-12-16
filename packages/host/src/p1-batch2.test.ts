import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { runLockedCommand } from "./pool-tools.js";
import { captureStepSnapshot, listTurnSnapshots } from "./turn-snapshot.js";
import { autoCommitVerifiedEdit, undoLastIrisCommit } from "./pool-atomic.js";
import { parseAttachmentPayload } from "./attachment-parser.js";

describe("P1 remaining 6 items", () => {
  it("streams command chunks, captures step snapshots, auto-commits + /undo, and parses attachments", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-p1b2-"));
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
      execFileSync("git", ["config", "user.email", "t@iris.local"], {
        cwd: dir,
        windowsHide: true,
      });
      execFileSync("git", ["config", "user.name", "Iris"], { cwd: dir, windowsHide: true });
      writeFileSync(join(dir, "a.txt"), "one\n", "utf8");
      execFileSync("git", ["add", "-A"], { cwd: dir, windowsHide: true });
      execFileSync("git", ["commit", "-m", "init"], { cwd: dir, windowsHide: true });

      const chunks: string[] = [];
      const cmdOut = await runLockedCommand("node -e \"console.log('stream-chunk')\"", dir, {
        turbo: true,
        allowWorktree: true,
        onOutputChunk: (c) => chunks.push(c),
      });
      expect(cmdOut).toContain("stream-chunk");
      expect(chunks.join("")).toContain("stream-chunk");

      const snap = await captureStepSnapshot(dir, 3, "edit_file");
      expect(snap?.stepIndex).toBe(3);
      expect(listTurnSnapshots()[0]?.toolName).toBe("edit_file");

      writeFileSync(join(dir, "a.txt"), "two\n", "utf8");
      // A commit takes only the files the turn changed (A-055); the owner's other changes stay uncommitted.
      const commit = await autoCommitVerifiedEdit(dir, "feat: update a.txt", ["a.txt"]);
      expect(commit.ok).toBe(true);
      const undo = await undoLastIrisCommit(dir);
      expect(undo.ok).toBe(true);

      const att = await parseAttachmentPayload({
        fileName: "data.csv",
        dataBase64: Buffer.from("col1,col2\n1,2\n", "utf8").toString("base64"),
      });
      expect(att.ok).toBe(true);
      expect(att.extractedText).toContain("col1,col2");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
