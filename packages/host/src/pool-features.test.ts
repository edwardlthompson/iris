import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createCheckpoint, listCheckpoints, rewindToCheckpoint } from "./checkpoints.js";
import {
  cronMatchesDate,
  deleteBot,
  deleteSchedule,
  listBots,
  listSchedules,
  saveBot,
  saveSchedule,
} from "./bots-schedules.js";
import { getRepoDiffSummary, revertRepoFile } from "./diff-review.js";
import { loadMcpServerConfigs } from "./pool-mcp.js";
import { detectFastVerifyCommand } from "./pool-verify.js";
import { webFetchUrl } from "./pool-web.js";
import { withTempWorktree } from "./pool-worktree.js";
import { appendRepoMemory, readRepoMemory } from "./repo-memory.js";
import { findSymbolInRepo } from "./symbol-index.js";
import { inferBotArchetype, rankVeniceBotModels, selectBestBotModel } from "./bot-router.js";
import {
  getBudgetSummary,
  recordRoutingSavings,
  saveBudgetConfig,
  shouldSoftThrottle,
} from "./budget-guard.js";
import { flushMorningDigest, isQuietHours, queueDigestItem } from "./quiet-digest.js";

const dirs: string[] = [];
const savedHome = process.env.IRIS_HOME;

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  while (dirs.length) {
    try {
      rmSync(dirs.pop()!, { recursive: true, force: true });
    } catch {
      /* Windows git handle cleanup */
    }
  }
});

/** One repo with one commit, made once for this file. Each test copies it, so a loaded run spawns git once here. */
let template = "";

beforeAll(() => {
  template = mkdtempSync(join(tmpdir(), "iris-git-template-"));
  execFileSync("git", ["init"], { cwd: template, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "test@iris.local"], {
    cwd: template,
    stdio: "ignore",
  });
  execFileSync("git", ["config", "user.name", "Iris Test"], { cwd: template, stdio: "ignore" });
  writeFileSync(join(template, "a.txt"), "v1\n", "utf8");
  execFileSync("git", ["add", "a.txt"], { cwd: template, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "init"], { cwd: template, stdio: "ignore" });
}, 60_000); // Five git processes on a loaded Windows run can pass vitest's 10-second hook default.

afterAll(() => {
  try {
    rmSync(template, { recursive: true, force: true });
  } catch {
    /* Windows git handle cleanup */
  }
});

function initTempGitRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-git-feat-"));
  dirs.push(dir);
  cpSync(template, dir, { recursive: true });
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
    expect(readFileSync(join(repo, "a.txt"), "utf8").trim()).toBe("v1");
  }, 15_000);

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

  it("manages custom Iris bots, schedules, and 5-field cron matching", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-home-bots-"));
    dirs.push(home);
    process.env.IRIS_HOME = home;

    const bot = saveBot({ name: "Morning Brief", systemPrompt: "Summarize AI news", mode: "chat" });
    expect(listBots().map((b) => b.name)).toContain("Morning Brief");
    expect(deleteBot(bot.id)).toBe(true);

    const sched = saveSchedule({
      name: "Daily AI",
      cron: "30 7 * * 1-5",
      prompt: "Top 5 stories",
      mode: "chat",
    });
    expect(listSchedules().length).toBe(1);
    expect(cronMatchesDate("30 7 * * 1-5", new Date(2026, 11, 2, 7, 30))).toBe(true);
    expect(cronMatchesDate("30 7 * * 1-5", new Date(2026, 11, 2, 8, 30))).toBe(false);
    expect(deleteSchedule(sched.id)).toBe(true);
  });

  it("summarizes repo diffs, reverts individual files, finds symbols, and loads MCP config", async () => {
    const repo = initTempGitRepo();
    writeFileSync(join(repo, "a.txt"), "changed line\n", "utf8");
    const diff = await getRepoDiffSummary(repo);
    expect(diff.files.some((f) => f.path === "a.txt")).toBe(true);
    expect((await revertRepoFile("a.txt", repo)).ok).toBe(true);
    expect(readFileSync(join(repo, "a.txt"), "utf8").trim()).toBe("v1");

    const sym = await findSymbolInRepo("findSymbolInRepo");
    expect(sym).toContain("symbol-index.ts");

    const home = mkdtempSync(join(tmpdir(), "iris-home-mcp-"));
    dirs.push(home);
    process.env.IRIS_HOME = home;
    writeFileSync(
      join(home, "mcp.json"),
      JSON.stringify({ mcpServers: { demo: { command: "node", args: ["-v"] } } }),
      "utf8",
    );
    const cfgs = loadMcpServerConfigs(repo);
    expect(cfgs.some((c) => c.name === "demo")).toBe(true);
  });

  it("ranks Venice chatbot models dynamically from live benchmark snapshot", async () => {
    expect(inferBotArchetype("Summarize today's AI news headlines")).toBe("research");
    expect(inferBotArchetype("Analyze legal and financial tradeoffs")).toBe("reasoning");
    expect(inferBotArchetype("Quick tldr reminder")).toBe("fast");
    expect(inferBotArchetype("Let's brainstorm podcast topics")).toBe("chat");

    const sample = [
      "venice/claude-opus-5-5",
      "venice/gemini-4-neon",
      "venice/claude-sonnet-5-5",
      "venice/openai-gpt-62-astra-pro",
    ];
    const ranked = rankVeniceBotModels("chat", sample);
    expect(ranked.length).toBeGreaterThan(0);
    const picked = await selectBestBotModel({
      prompt: "Summarize today's AI news headlines",
      availableModels: sample,
    });
    expect(picked.archetype).toBe("research");
    expect(picked.modelId).toMatch(/^pool:venice\//);
  });

  it("enforces budget soft-throttle, tracks routing savings, and queues/flushes Quiet Hours digest", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-home-budget-"));
    dirs.push(home);
    process.env.IRIS_HOME = home;

    const cfg = saveBudgetConfig({
      monthlyCapUsd: 20,
      softThrottlePct: 80,
      quietHours: { enabled: true, startHour: 23, endHour: 7 },
    });
    expect(shouldSoftThrottle(15, cfg)).toBe(false);
    expect(shouldSoftThrottle(16.5, cfg)).toBe(true);

    const saved = recordRoutingSavings("venice/gemini-3-8-flash", 0.002, 1000);
    expect(saved).toBeGreaterThan(0);
    const sum = getBudgetSummary(16.5);
    expect(sum.throttled).toBe(true);
    expect(sum.turns30d).toBe(1);

    expect(isQuietHours(cfg.quietHours, new Date(2026, 11, 2, 23, 30))).toBe(true);
    expect(isQuietHours(cfg.quietHours, new Date(2026, 11, 2, 3, 15))).toBe(true);
    expect(isQuietHours(cfg.quietHours, new Date(2026, 11, 2, 10, 0))).toBe(false);

    queueDigestItem({ botId: "b1", name: "Morning Brief", summary: "5 AI stories", ok: true });
    const digest = flushMorningDigest();
    expect(digest.count).toBe(1);
    expect(digest.text).toContain("Morning Brief");
    expect(flushMorningDigest().count).toBe(0);
  });
});
