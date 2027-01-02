import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleCodeExtraMessage } from "./control-code-extras.js";

type Sent = Record<string, unknown>;

const git = (cwd: string, args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim();

describe("rewind hunk controls (STR-05)", () => {
  let home: string;
  let repo: string;
  let head: string;
  let previousHome: string | undefined;

  const readReadme = (): string =>
    readFileSync(join(repo, "README.md"), "utf8").replace(/\r\n/g, "\n");

  beforeEach(() => {
    previousHome = process.env.IRIS_HOME;
    home = mkdtempSync(join(tmpdir(), "iris-hunk-home-"));
    repo = mkdtempSync(join(tmpdir(), "iris-hunk-repo-"));
    process.env.IRIS_HOME = home;
    git(repo, ["init", "-q"]);
    git(repo, ["config", "user.name", "Iris Test"]);
    git(repo, ["config", "user.email", "iris-test@example.invalid"]);
    const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
    writeFileSync(join(repo, "README.md"), `${lines.join("\n")}\n`, "utf8");
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-q", "-m", "base"]);
    head = git(repo, ["rev-parse", "HEAD"]);
    writeFileSync(
      join(repo, "README.md"),
      readReadme()
        .replace("line 2\n", "LINE 2 CHANGED\n")
        .replace("line 28\n", "LINE 28 CHANGED\n"),
      "utf8",
    );
    writeFileSync(
      join(home, "checkpoints.json"),
      JSON.stringify([
        { id: "cp-head", repo, ref: head, clean: true, label: "before edit", at: 1 },
      ]),
      "utf8",
    );
  });

  afterEach(() => {
    if (previousHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = previousHome;
    rmSync(home, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  });

  it("says so when the repo has no checkpoint", async () => {
    rmSync(join(home, "checkpoints.json"));
    const sent: Sent[] = [];
    await handleCodeExtraMessage({ type: "rewind_hunks" }, (m) => sent.push(m as Sent), {
      root: repo,
    });
    expect(sent[0]).toEqual({
      type: "rewind_hunks_result",
      ok: false,
      error: "No checkpoint found for this repo.",
    });
  });

  it("lists the hunks that differ from the newest checkpoint, read only", async () => {
    const sent: Sent[] = [];
    await handleCodeExtraMessage({ type: "rewind_hunks" }, (m) => sent.push(m as Sent), {
      root: repo,
    });
    expect(sent[0]).toMatchObject({
      type: "rewind_hunks_result",
      ok: true,
      checkpoint: { id: "cp-head", label: "before edit", at: 1 },
      total: 2,
    });
    const hunks = sent[0]?.hunks as Array<{ path: string; index: number }>;
    expect(hunks.map((h) => [h.path, h.index])).toEqual([
      ["README.md", 1],
      ["README.md", 2],
    ]);
  });

  it("reverts a hunk only with confirm, and keeps the discarded edit under a recovery ref", async () => {
    const sent: Sent[] = [];
    const send = (m: unknown): void => {
      sent.push(m as Sent);
    };
    // The phone sends back the fingerprint it was shown in the list, so take it from a real listing.
    const listed: Sent[] = [];
    await handleCodeExtraMessage({ type: "rewind_hunks" }, (m) => listed.push(m as Sent), {
      root: repo,
    });
    const fingerprint = (listed[0]?.hunks as Array<{ index: number; fingerprint: string }>).find(
      (h) => h.index === 2,
    )?.fingerprint;
    await handleCodeExtraMessage(
      { type: "rewind_hunk_revert", path: "README.md", index: 2, fingerprint },
      send,
      {
        root: repo,
      },
    );
    expect(sent[0]).toMatchObject({
      type: "rewind_hunk_revert_result",
      ok: false,
      needsConfirm: true,
    });
    expect(readReadme()).toContain("LINE 28 CHANGED");

    await handleCodeExtraMessage(
      { type: "rewind_hunk_revert", path: "README.md", index: 2, fingerprint, confirm: true },
      send,
      { root: repo },
    );
    expect(sent[1]).toMatchObject({ type: "rewind_hunk_revert_result", ok: true });
    const recoveryRef = String(sent[1]?.recoveryRef);
    expect(recoveryRef).toMatch(/^refs\/iris\/recovery\//);
    expect(readReadme()).not.toContain("LINE 28 CHANGED");
    expect(readReadme()).toContain("LINE 2 CHANGED");
    expect(git(repo, ["show", `${recoveryRef}:README.md`])).toContain("LINE 28 CHANGED");
  });

  it("refuses a revert whose fingerprint no longer matches, and changes nothing", async () => {
    const sent: Sent[] = [];
    await handleCodeExtraMessage(
      {
        type: "rewind_hunk_revert",
        path: "README.md",
        index: 2,
        fingerprint: "0000000000000000",
        confirm: true,
      },
      (m) => sent.push(m as Sent),
      { root: repo },
    );
    expect(sent[0]).toMatchObject({ type: "rewind_hunk_revert_result", ok: false });
    expect(String(sent[0]?.message)).toMatch(/moved since you opened the list/);
    expect(readReadme()).toContain("LINE 28 CHANGED");
  });

  it("refuses a hunk index that is not in the diff", async () => {
    const sent: Sent[] = [];
    await handleCodeExtraMessage(
      { type: "rewind_hunk_revert", path: "README.md", index: 7, confirm: true },
      (m) => sent.push(m as Sent),
      { root: repo },
    );
    expect(sent[0]).toMatchObject({ type: "rewind_hunk_revert_result", ok: false });
    expect(readReadme()).toContain("LINE 28 CHANGED");
  });
});
