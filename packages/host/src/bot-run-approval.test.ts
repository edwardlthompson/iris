import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runBotTurn, type BotTurnOpts } from "./bot-run.js";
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

let root = "";
let savedHome: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-bot-run-approval-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = root;
  // The owner has chosen this folder as the repo, so repo bots may run in it.
  writeFileSync(join(root, "workspace.json"), JSON.stringify({ path: root, explicit: true }));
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
  rmSync(root, { recursive: true, force: true });
});

function turnOpts(bot: IrisBot, extra: Partial<BotTurnOpts> = {}): BotTurnOpts {
  return {
    bot,
    text: "Hi",
    chain: [bot.id],
    budget: newBotCallBudget(),
    listBots,
    onPeer: () => {},
    ...extra,
  };
}

/** The options of the last pool call. */
function lastPoolOpts() {
  const calls = vi.mocked(runPoolTurn).mock.calls;
  return calls[calls.length - 1]![2]!;
}

describe("a bot turn passes its approval level and reply tier", () => {
  it("a new bot runs at Ask, and not in Turbo", async () => {
    const bot = saveBot({ name: "Coder", systemPrompt: "Fix things.", mode: "repo" });
    await runBotTurn(turnOpts(bot));
    expect(lastPoolOpts()).toMatchObject({ approval: "ask", turbo: false });
  });

  it("a repo bot set to Turbo runs without asking", async () => {
    const bot = saveBot({
      name: "Coder",
      systemPrompt: "Fix things.",
      mode: "repo",
      approval: "turbo",
    });
    await runBotTurn(turnOpts(bot));
    expect(lastPoolOpts()).toMatchObject({ approval: "turbo", turbo: true });
  });

  it("Chat Turbo in ui-prefs wins over a bot saved as Ask", async () => {
    writeFileSync(join(root, "ui-prefs.json"), JSON.stringify({ approval: "turbo" }));
    const bot = saveBot({
      name: "Coder",
      systemPrompt: "Fix things.",
      mode: "repo",
      approval: "ask",
    });
    await runBotTurn(turnOpts(bot));
    expect(lastPoolOpts()).toMatchObject({ approval: "turbo", turbo: true });
  });

  it("a question from another bot is never in Turbo, and its approvals go to the same phone", async () => {
    const bot = saveBot({
      name: "Coder",
      systemPrompt: "Fix things.",
      mode: "repo",
      approval: "turbo",
    });
    const approve = vi.fn(async () => true);
    await runBotTurn(turnOpts(bot, { askedBy: "Asker", approve }));
    const opts = lastPoolOpts();
    expect(opts).toMatchObject({ turbo: false, chatOnly: true });
    expect(await opts.onApproval?.("web_fetch: https://example.com")).toBe(true);
    // The sheet names the bot whose step this is, and who asked it to answer.
    expect(approve).toHaveBeenCalledWith({
      bot: "Coder",
      askedBy: "Asker",
      summary: "web_fetch: https://example.com",
      detail: "web_fetch: https://example.com",
    });
  });

  it("a step passes its whole text to the phone, not only the summary", async () => {
    const bot = saveBot({ name: "Helper", systemPrompt: "Be brief.", mode: "chat" });
    const approve = vi.fn(async () => true);
    await runBotTurn(turnOpts(bot, { approve }));
    await lastPoolOpts().onApproval?.(
      "Run: pnpm test",
      "Run: pnpm test --filter host -- --reporter=verbose",
    );
    expect(approve).toHaveBeenCalledWith({
      bot: "Helper",
      askedBy: undefined,
      summary: "Run: pnpm test",
      detail: "Run: pnpm test --filter host -- --reporter=verbose",
    });
  });

  it("with no approval channel, a step that needs approval is refused", async () => {
    const bot = saveBot({ name: "Helper", systemPrompt: "Be brief.", mode: "chat" });
    await runBotTurn(turnOpts(bot));
    expect(await lastPoolOpts().onApproval?.("web_fetch: https://example.com")).toBe(false);
  });

  it("passes the reply tier to the router, and the default is Balanced", async () => {
    const max = saveBot({ name: "Deep", systemPrompt: "Be brief.", replyTier: "expensive" });
    await runBotTurn(turnOpts(max));
    expect(vi.mocked(selectBestBotModel)).toHaveBeenLastCalledWith(
      expect.objectContaining({ tier: "expensive", disabledTiers: [] }),
    );
    // A bot with no named tier is Auto: Stage 1 reads "Be brief." as unsure, so the turn starts on Savings (as the coding chat does).
    const plain = saveBot({ name: "Plain", systemPrompt: "Be brief." });
    await runBotTurn(turnOpts(plain));
    expect(vi.mocked(selectBestBotModel)).toHaveBeenLastCalledWith(
      expect.objectContaining({ tier: "savings", disabledTiers: [] }),
    );
  });

  it("passes Chat disabled tiers so Expensive stays off", async () => {
    writeFileSync(join(root, "ui-prefs.json"), JSON.stringify({ disabledTiers: ["expensive"] }));
    const bot = saveBot({ name: "Shop", systemPrompt: "Find deals.", replyTier: "expensive" });
    await runBotTurn(turnOpts(bot));
    expect(vi.mocked(selectBestBotModel)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tier: "balanced",
        disabledTiers: ["expensive"],
      }),
    );
  });

  it("passes the bot's web search setting to the pool turn, and unset counts as on", async () => {
    const quiet = saveBot({
      name: "Quiet",
      systemPrompt: "Be brief.",
      mode: "chat",
      webSearch: false,
    });
    await runBotTurn(turnOpts(quiet));
    expect(lastPoolOpts()).toMatchObject({ webTools: false });
    const open = saveBot({ name: "Open", systemPrompt: "Be brief.", mode: "chat" });
    await runBotTurn(turnOpts(open));
    expect(lastPoolOpts()).toMatchObject({ webTools: true });
  });
});

describe("a free bot runs at its own saved level with the full toolset", () => {
  it("a chat bot saved as Turbo runs free, with no chat-only limit", async () => {
    const bot = saveBot({ name: "Helper", systemPrompt: "Help.", approval: "turbo" });
    await runBotTurn(turnOpts(bot));
    expect(lastPoolOpts()).toMatchObject({ approval: "turbo", turbo: true, chatOnly: false });
  });

  // X-023: an explicit profile is kept, so a research profile keeps its chat-only limit on a chat bot.
  it("a chat bot's explicit research profile keeps its chat-only limit", async () => {
    const bot = saveBot({ name: "Helper", systemPrompt: "Help.", profile: "research" });
    await runBotTurn(turnOpts(bot));
    expect(lastPoolOpts()).toMatchObject({ chatOnly: true });
  });

  it("a scheduled codebot runs free at its saved Turbo level", async () => {
    const bot = saveBot({ name: "Argus", systemPrompt: "Scan.", mode: "repo", approval: "turbo" });
    await runBotTurn(turnOpts(bot, { scheduled: true }));
    expect(lastPoolOpts()).toMatchObject({ approval: "turbo", turbo: true, chatOnly: false });
  });

  it("Chat's Turbo does not unlock a free bot saved as Ask", async () => {
    writeFileSync(join(root, "ui-prefs.json"), JSON.stringify({ approval: "turbo" }));
    const bot = saveBot({ name: "Reader", systemPrompt: "Read.", approval: "ask" });
    await runBotTurn(turnOpts(bot));
    expect(lastPoolOpts()).toMatchObject({ approval: "ask", turbo: false });
  });

  it("a Repo Agent saved to every repo runs free at its saved Turbo, even when Chat is Ask", async () => {
    writeFileSync(join(root, "ui-prefs.json"), JSON.stringify({ approval: "ask" }));
    const bot = saveBot({
      name: "News Bot",
      systemPrompt: "Sweep the repos.",
      mode: "repo",
      repoScope: "all",
      approval: "turbo",
    });
    await runBotTurn(turnOpts(bot));
    expect(lastPoolOpts()).toMatchObject({ approval: "turbo", turbo: true, chatOnly: false });
  });

  it("a free bot saved as Turbo only asks when it answers another bot", async () => {
    const bot = saveBot({ name: "Helper", systemPrompt: "Help.", approval: "turbo" });
    await runBotTurn(turnOpts(bot, { askedBy: "Asker" }));
    expect(lastPoolOpts()).toMatchObject({ approval: "ask", turbo: false, chatOnly: true });
  });
});
