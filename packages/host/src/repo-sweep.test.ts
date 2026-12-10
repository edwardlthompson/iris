import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMPARABLES_MAX_AGE_MS,
  REPO_RECORD_MAX_AGE_MS,
  readHeadSha,
  summarizeReadme,
  sweepRepos,
  updateTargetsFrom,
} from "./repo-sweep.js";

function makeRepo(root: string, name: string, opts: { head?: string; readme?: string } = {}) {
  const dir = join(root, name);
  mkdirSync(join(dir, ".git", "refs", "heads"), { recursive: true });
  const sha = opts.head ?? "a".repeat(40);
  writeFileSync(join(dir, ".git", "HEAD"), "ref: refs/heads/main\n");
  writeFileSync(join(dir, ".git", "refs", "heads", "main"), `${sha}\n`);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, description: "demo" }));
  mkdirSync(join(dir, "src"));
  mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
  writeFileSync(join(dir, ".github", "workflows", "ci.yml"), "name: ci\n");
  writeFileSync(join(dir, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
  writeFileSync(join(dir, "README.md"), opts.readme ?? `# ${name}\n\nA small demo app.\n`);
  return dir;
}

describe("repo sweep", () => {
  it("reads the HEAD sha from a branch ref", () => {
    const root = mkdtempSync(join(tmpdir(), "sweep-head-"));
    const dir = makeRepo(root, "alpha", { head: "b".repeat(40) });
    expect(readHeadSha(dir)).toBe("b".repeat(40));
  });

  it("returns null for a folder without a readable HEAD", () => {
    const root = mkdtempSync(join(tmpdir(), "sweep-nohead-"));
    expect(readHeadSha(join(root, "missing"))).toBeNull();
  });

  it("summarises the README: first prose paragraph, no headings or badges", () => {
    const text =
      "# Title\n\n[![ci](x.svg)](y)\n\nIris is a host for local bots.\nIt talks to phones.\n\nMore.";
    expect(summarizeReadme(text)).toBe("Iris is a host for local bots. It talks to phones.");
    expect(summarizeReadme("")).toBe("");
  });

  it("caps long summaries", () => {
    const long = "word ".repeat(200);
    expect(summarizeReadme(long).length).toBeLessThanOrEqual(283);
  });

  it("lists manifests, lockfiles and workflow files as update targets", () => {
    const targets = updateTargetsFrom(
      ["package.json", "pnpm-lock.yaml", "pyproject.toml", "src", "README.md"],
      ["ci.yml"],
    );
    expect(targets).toEqual([
      "package.json",
      "pnpm-lock.yaml",
      "pyproject.toml",
      ".github/workflows/ci.yml",
    ]);
  });

  it("builds a record per repo and reuses it while HEAD is unchanged", async () => {
    const root = mkdtempSync(join(tmpdir(), "sweep-run-"));
    const alpha = makeRepo(root, "alpha");
    const indexFile = join(root, "repo-sweep.json");
    const repos = [{ name: "alpha", path: alpha }];

    const first = await sweepRepos(repos, { indexFile, now: 1_000 });
    expect(first.rebuilt).toEqual(["alpha"]);
    expect(first.reused).toEqual([]);
    const rec = first.records[0]!;
    expect(rec.about).toBe("A small demo app.");
    expect(rec.structure).toContain("src");
    expect(rec.updateTargets).toContain("package.json");
    expect(rec.comparables).toEqual([]);

    const second = await sweepRepos(repos, { indexFile, now: 2_000 });
    expect(second.reused).toEqual(["alpha"]);
    expect(second.rebuilt).toEqual([]);
    expect(JSON.parse(readFileSync(indexFile, "utf8")).repos.alpha.head).toBe("a".repeat(40));
  });

  it("rebuilds a record when HEAD moves, and keeps its comparables", async () => {
    const root = mkdtempSync(join(tmpdir(), "sweep-move-"));
    const alpha = makeRepo(root, "alpha");
    const indexFile = join(root, "repo-sweep.json");
    const repos = [{ name: "alpha", path: alpha }];
    await sweepRepos(repos, { indexFile, now: 1_000 });

    // Simulate the bot filling comparables, then a new commit.
    const idx = JSON.parse(readFileSync(indexFile, "utf8"));
    idx.repos.alpha.comparables = ["Other Tool"];
    idx.repos.alpha.comparablesAt = 1_000;
    writeFileSync(indexFile, JSON.stringify(idx));
    writeFileSync(join(alpha, ".git", "refs", "heads", "main"), `${"c".repeat(40)}\n`);

    const moved = await sweepRepos(repos, { indexFile, now: 2_000 });
    expect(moved.rebuilt).toEqual(["alpha"]);
    expect(moved.records[0]!.comparables).toEqual(["Other Tool"]);
  });

  it("rebuilds a record older than the max age", async () => {
    const root = mkdtempSync(join(tmpdir(), "sweep-age-"));
    const alpha = makeRepo(root, "alpha");
    const indexFile = join(root, "repo-sweep.json");
    const repos = [{ name: "alpha", path: alpha }];
    await sweepRepos(repos, { indexFile, now: 1_000 });
    const later = await sweepRepos(repos, { indexFile, now: 1_000 + REPO_RECORD_MAX_AGE_MS + 1 });
    expect(later.rebuilt).toEqual(["alpha"]);
  });

  it("flags comparables as due once they are older than their max age", async () => {
    const root = mkdtempSync(join(tmpdir(), "sweep-due-"));
    const alpha = makeRepo(root, "alpha");
    const indexFile = join(root, "repo-sweep.json");
    const repos = [{ name: "alpha", path: alpha }];
    const first = await sweepRepos(repos, { indexFile, now: 1_000 });
    expect(first.comparablesDue).toEqual(["alpha"]);

    const idx = JSON.parse(readFileSync(indexFile, "utf8"));
    idx.repos.alpha.comparables = ["Other Tool"];
    idx.repos.alpha.comparablesAt = 1_000;
    writeFileSync(indexFile, JSON.stringify(idx));
    const fresh = await sweepRepos(repos, { indexFile, now: 2_000 });
    expect(fresh.comparablesDue).toEqual([]);
    const stale = await sweepRepos(repos, {
      indexFile,
      now: 1_000 + COMPARABLES_MAX_AGE_MS + 1,
    });
    expect(stale.comparablesDue).toEqual(["alpha"]);
  });
});

describe("sweep reply", () => {
  it("lists each repo with its cache tag and due comparables", async () => {
    const { formatSweepReply } = await import("./repo-sweep.js");
    const text = formatSweepReply({
      records: [
        {
          name: "alpha",
          path: "/x/alpha",
          head: "abcdef1234567890abcdef1234567890abcdef12",
          scannedAt: 1,
          about: "A demo.",
          structure: ["src"],
          updateTargets: ["package.json"],
          comparables: [],
          comparablesAt: null,
        },
      ],
      rebuilt: ["alpha"],
      reused: [],
      comparablesDue: ["alpha"],
      missing: ["gone"],
    });
    expect(text).toContain("1 repo(s) indexed, 1 rebuilt, 0 reused.");
    expect(text).toContain(
      "- **alpha** (rebuilt, HEAD abcdef1)\n  A demo.\n  Update targets: package.json",
    );
    expect(text).toContain("Comparables due for a web refresh: alpha.");
    expect(text).toContain("Missing on disk: gone.");
  });
});
