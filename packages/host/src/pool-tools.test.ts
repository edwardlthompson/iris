import { describe, expect, it } from "vitest";
import {
  deleteLockedFile,
  diffPaths,
  editLockedFile,
  fileWindow,
  grepLockedFiles,
  listLockedFiles,
  matchCommand,
  POOL_TOOLS,
  runLockedCommand,
  selectScopedTools,
  userContent,
  writeLockedFile,
} from "./pool-tools.js";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lockedRepo } from "./workspace-lock.js";

describe("pool tools", () => {
  it("allowlists four commands and rejects extras", () => {
    expect(matchCommand("pnpm test")).toEqual(["pnpm", "test"]);
    expect(matchCommand("git status")).toEqual(["git", "status"]);
    expect(matchCommand("pnpm test --watch")).toBeNull();
    expect(matchCommand("rm -rf")).toBeNull();
  });

  it("rejects a diff that leaves the lock", () => {
    expect(diffPaths("--- a/src/a.ts\n+++ b/src/a.ts\n")).toEqual(["src/a.ts", "src/a.ts"]);
    expect(diffPaths("--- a/../secret\n+++ b/../secret\n")).toBeNull();
  });

  it("returns a numbered line window instead of the whole file", () => {
    const text = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join("\n");
    const view = fileWindow(text, "90", "5");
    expect(view).toContain("showing 90-94");
    expect(view).toContain("90|line 90");
    expect(view).not.toContain("1|line 1");
  });
  it("sends photos as image_url parts", () => {
    const content = userContent("look", [{ data: "abc", type: "image/png" }]);
    expect(Array.isArray(content)).toBe(true);
    expect(JSON.stringify(content)).toContain("data:image/png;base64,abc");
  });

  it("runs shell commands directly in the locked repo when turbo is enabled", async () => {
    const out = await runLockedCommand("node -e \"console.log('turbo-ok')\"", lockedRepo().path, {
      turbo: true,
    });
    expect(out).toContain("turbo-ok");
  });

  it("writes files strictly inside the locked root and rejects escapes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-write-"));
    try {
      const ok = await writeLockedFile("docs/REVIEW.md", "# Review\nAll good.\n", dir);
      expect(ok).toContain("Wrote docs/REVIEW.md");
      expect(readFileSync(join(dir, "docs", "REVIEW.md"), "utf8")).toContain("All good.");
      expect(await writeLockedFile("../escape.txt", "nope", dir)).toMatch(/Rejected/);
      expect(await writeLockedFile(".git/config", "nope", dir)).toMatch(/Rejected/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("edits, lists, searches, and deletes files inside the locked repo", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-agent-tools-"));
    try {
      await writeLockedFile("src/demo.ts", "export const greeting = 'hello';\n", dir);
      const listed = await listLockedFiles(".", "demo", dir);
      expect(listed).toContain("src/demo.ts");

      const edited = await editLockedFile("src/demo.ts", "'hello'", "'world'", dir);
      expect(edited).toContain("Edited src/demo.ts (1 replacement)");
      expect(readFileSync(join(dir, "src", "demo.ts"), "utf8")).toContain("'world'");

      const deleted = await deleteLockedFile("src/demo.ts", dir);
      expect(deleted).toBe("Deleted src/demo.ts");
      expect(await listLockedFiles(".", "demo", dir)).toBe("(no matching files)");

      const grepOut = await grepLockedFiles("export function matchCommand", "packages/host/src");
      expect(grepOut).toContain("pool-tools.ts");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("kills a running child command immediately when AbortSignal fires", async () => {
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 120);
    const out = await runLockedCommand('node -e "setTimeout(() => {}, 15000)"', process.cwd(), {
      turbo: true,
      allowWorktree: true,
      signal: ctl.signal,
    });
    expect(out).toContain("Stopped by user");
  });
});

describe("scoped toolset", () => {
  const names = (prompt: string) =>
    selectScopedTools(POOL_TOOLS, { prompt }).map((t) => t.function.name);

  it("keeps the lean core for a plain coding prompt", () => {
    const got = names("Rename the helper in src/a.ts and fix the typo in the README");
    expect(got).toContain("propose_command");
    expect(got).toContain("edit_file");
    expect(got).not.toContain("device_action");
    expect(got).not.toContain("shell_session");
  });

  it.each([
    "Launch the desktop app, import every feed, and check each one.",
    "Smoke the Android app: repeat on Android only if a device can be used without unlocking it.",
    "Open it on the tablet and tap the Import button on the phone.",
    "Use the Iris remote to read the screen.",
    "Call device_action with node_capabilities for the desktop.",
  ])("offers device_action when the prompt is about driving an app on a device: %s", (prompt) => {
    expect(names(prompt)).toContain("device_action");
  });

  it.each([
    "Push to the remote and open a PR.",
    "Fix the phone chat view layout.",
    "Rename the device list helper.",
  ])("does not offer device_action for a prompt that only mentions the word: %s", (prompt) => {
    expect(names(prompt)).not.toContain("device_action");
  });

  it.each([
    "Start the dev server and watch the build output.",
    "Launch the desktop app and keep it running in the background.",
    "Run the app, then check the long-running import.",
  ])("offers shell_session when the prompt needs a process that keeps running: %s", (prompt) => {
    expect(names(prompt)).toContain("shell_session");
  });

  it("still adds the earlier keyword tools", () => {
    expect(names("Take a screenshot of the browser")).toContain("browser_action");
    expect(names("Open the PDF and summarise it")).toContain("inspect_document");
  });
});
