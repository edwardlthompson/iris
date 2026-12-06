import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_REPO_REASON, runBotTurn, type BotTurnOpts } from "./bot-run.js";
import { newBotCallBudget } from "./bot-peers.js";
import { selectBestBotModel } from "./bot-router.js";
import { listBots, saveBot, type IrisBot } from "./bots-schedules.js";
import { runPoolTurn } from "./pool-runtime.js";

vi.mock("./pool-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pool-runtime.js")>()),
  probePoolStatus: vi.fn(async () => ({ models: ["venice/x"] })),
  runPoolTurn: vi.fn(),
}));
vi.mock("./bot-router.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-router.js")>()),
  selectBestBotModel: vi.fn(),
}));

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-repo-lock-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
  vi.mocked(runPoolTurn).mockReset();
  vi.mocked(runPoolTurn).mockResolvedValue({
    text: "ok",
    model: "pool:venice/x",
    stopReason: "end_turn",
    steps: [],
    usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
  });
  vi.mocked(selectBestBotModel).mockReset();
  vi.mocked(selectBestBotModel).mockResolvedValue({
    modelId: "pool:venice/x",
    archetype: "chat",
    reason: "stub",
  });
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

function turnOpts(bot: IrisBot): BotTurnOpts {
  return {
    bot,
    text: "Fix the typo",
    chain: [bot.id],
    budget: newBotCallBudget(),
    listBots,
    onPeer: () => {},
  };
}

function gitRepo(name: string): string {
  const dir = join(home, name);
  mkdirSync(dir, { recursive: true });
  execFileSync("git", ["init", "-q", dir]);
  return dir;
}

describe("a repo bot runs only in a repo the owner chose", () => {
  it("with no repo chosen, a repo turn is refused with a reason, and nothing runs", async () => {
    const bot = saveBot({ name: "Coder", systemPrompt: "Fix things.", mode: "repo" });
    const result = await runBotTurn(turnOpts(bot));
    expect(result).toEqual({ ok: false, error: NO_REPO_REASON });
    expect(runPoolTurn).not.toHaveBeenCalled();
  });

  it("a lock the host wrote from its own folder does not count as chosen", async () => {
    const repo = gitRepo("guessed");
    writeFileSync(join(home, "workspace.json"), JSON.stringify({ path: repo }));
    const bot = saveBot({ name: "Coder", systemPrompt: "Fix things.", mode: "repo" });
    expect((await runBotTurn(turnOpts(bot))).ok).toBe(false);
    expect(runPoolTurn).not.toHaveBeenCalled();
  });

  it("once the owner chooses a repo, the repo turn runs in it", async () => {
    // The owner's choice, written as setLockedRepo writes it. setLockedRepo asks git first, and that call can miss its
    // 3-second timeout on a loaded machine. setLockedRepo has its own tests.
    const repo = gitRepo("chosen");
    writeFileSync(join(home, "workspace.json"), JSON.stringify({ path: repo, explicit: true }));
    const bot = saveBot({ name: "Coder", systemPrompt: "Fix things.", mode: "repo" });
    const result = await runBotTurn(turnOpts(bot));
    expect(result.ok).toBe(true);
    expect(runPoolTurn).toHaveBeenCalledTimes(1);
  });

  it("a chat bot needs no repo", async () => {
    const bot = saveBot({ name: "Helper", systemPrompt: "Be brief.", mode: "chat" });
    expect((await runBotTurn(turnOpts(bot))).ok).toBe(true);
    expect(runPoolTurn).toHaveBeenCalledTimes(1);
  });
});
