import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { deleteLockedFile, editLockedFileEdits, rejectedPathMessage } from "./pool-agent-tools.js";
import { outlineLockedFile } from "./pool-outline.js";
import { missingPathMessage } from "./pool-tool-repair.js";

const dirs: string[] = [];
const repo = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "iris-path-reject-"));
  dirs.push(dir);
  writeFileSync(join(dir, "a.txt"), "hello\n");
  return dir;
};
afterEach(() => {
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const pair = [{ target: "hello", replacement: "bye" }];

describe("why a file path was refused", () => {
  it("says so plainly when the call had no path at all", () => {
    for (const empty of ["", "   ", "./"]) {
      const msg = rejectedPathMessage(empty);
      expect(msg).toContain("no file path was given");
      expect(msg).toContain('"path"');
      expect(msg).not.toContain("must stay inside");
    }
  });

  it("names an absolute path and asks for a repo-relative one", () => {
    for (const abs of ["/etc/hosts", "C:/Users/x/a.txt", "C:\\Users\\x\\a.txt"]) {
      const msg = rejectedPathMessage(abs);
      expect(msg).toContain("is absolute");
      expect(msg).toContain("relative to the repo root");
    }
  });

  it("names a path that climbs out of the repo", () => {
    expect(rejectedPathMessage("../outside.txt")).toContain('"../outside.txt" leaves the repo');
    expect(rejectedPathMessage("a/../../b.txt")).toContain("leaves the repo");
  });

  it("names a path inside .git", () => {
    expect(rejectedPathMessage(".git/config")).toContain('".git/config" is inside .git');
    expect(rejectedPathMessage(".git")).toContain("is inside .git");
  });

  it("every message starts with Rejected: so the runtime counts it as a failed call", () => {
    for (const p of ["", "/x", "../x", ".git/x"])
      expect(rejectedPathMessage(p)).toMatch(/^Rejected: /);
  });
});

describe("the file tools use those reasons", () => {
  it("edit_file with no path no longer claims the path left the repo", async () => {
    const out = await editLockedFileEdits("", pair, repo());
    expect(out).toContain("no file path was given");
    expect(out).not.toContain("must stay inside");
  });

  it("edit_file with an absolute path says it is absolute", async () => {
    expect(await editLockedFileEdits("C:/x/a.txt", pair, repo())).toContain("is absolute");
  });

  it("delete_file and get_outline give the same reasons", async () => {
    const dir = repo();
    expect(await deleteLockedFile("", dir)).toContain("no file path was given");
    expect(await deleteLockedFile("../a.txt", dir)).toContain("leaves the repo");
    expect(await outlineLockedFile("", dir)).toContain("no file path was given");
    expect(await outlineLockedFile("/a.txt", dir)).toContain("is absolute");
  });

  it("a good path still edits", async () => {
    const out = await editLockedFileEdits("a.txt", pair, repo());
    expect(out).toContain("Edited a.txt (1 replacement).");
  });
});

describe("a file call that arrives without its path", () => {
  it("is fine when the path is there", () => {
    expect(missingPathMessage("edit_file", { path: "a.txt", target: "x" })).toBeNull();
    expect(missingPathMessage("write_file", { path: " a.txt " })).toBeNull();
  });

  it("names the fields that did arrive, so the model can see what was lost", () => {
    const msg = missingPathMessage("edit_file", { replacement: "}", target: "" });
    expect(msg).toMatch(/^Rejected: edit_file arrived without a "path"/);
    // The empty target did not arrive in any useful sense, so it is not listed.
    expect(msg).toContain("(fields that arrived: replacement)");
    expect(msg).toContain("write_file");
  });

  it("does not suggest write_file to write_file itself", () => {
    const msg = missingPathMessage("write_file", { content: "x" });
    expect(msg).toMatch(/^Rejected: write_file arrived without a "path"/);
    expect(msg).not.toContain("use write_file");
  });

  it("says the arguments could not be read when nothing arrived and the text was not JSON", () => {
    const raw = '{"path": shared/domain/build.gradle.kts", "target": ';
    const msg = missingPathMessage("edit_file", {}, raw);
    expect(msg).toContain("could not be read as JSON");
    expect(msg).toContain('{"path": shared/domain');
    expect(msg).toMatch(/^Rejected: /);
  });

  it("says no fields arrived when the arguments were empty", () => {
    expect(missingPathMessage("edit_file", {}, "{}")).toContain("no fields");
    expect(missingPathMessage("edit_file", {})).toContain("no fields");
  });
});
