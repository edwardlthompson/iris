import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { clearProviderHolds } from "./bot-provider-holds.js";
import { runBotTurn } from "./bot-run.js";
import { listBots, saveBot } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";
import type { BotLadderInputs } from "./bot-cli-fallback.js";

const cliCalls: Array<{ onlyLeg?: string | undefined }> = [];
let mockLadder: BotLadderInputs | null = null;
let cliReplyFor: (onlyLeg?: string) => { model: string; text: string } | null = (onlyLeg) =>
  onlyLeg === "antigravity" ? { model: "antigravity/cli", text: "Answered by Antigravity." } : null;

vi.mock("./bot-fallback-legs.js", () => ({
  askCliLegs: vi.fn(async () => ({ ok: false, error: "off" })),
  askOllamaDirect: vi.fn(async () => ({ ok: false, error: "off" })),
  askLlamacppDirect: vi.fn(async () => ({ ok: false, error: "off" })),
}));

vi.mock("./bot-cli-fallback.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./bot-cli-fallback.js")>();
  return {
    ...actual,
    botLadderInputs: vi.fn(async () => mockLadder),
    tryBotCliFallback: vi.fn(async (opts: { onlyLeg?: string }) => {
      cliCalls.push({ onlyLeg: opts.onlyLeg });
      const res = cliReplyFor(opts.onlyLeg);
      if (!res) return null;
      return { ...res, usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 } };
    }),
  };
});

vi.mock("./bot-router.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-router.js")>()),
  selectBestBotModel: vi.fn(async () => ({
    modelId: "pool:venice/good",
    archetype: "orchestrator",
    reason: "Pool pick for test",
  })),
}));

const poolCalls: string[] = [];
const fakeFetch = vi.fn(
  async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    const url = String(input);
    if (url.endsWith("/v1/models")) {
      return new Response(JSON.stringify({ data: [{ id: "venice/good" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/json/list")) return new Response("", { status: 404 });
    const body = JSON.parse(String(init?.body ?? "{}")) as { model: string };
    poolCalls.push(body.model);
    const lines = [
      `data: ${JSON.stringify({ model: body.model, choices: [{ delta: { content: "Pool reply." } }] })}`,
      "",
      `data: ${JSON.stringify({ model: body.model, choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })}`,
      "",
      "data: [DONE]",
      "",
    ];
    return new Response(lines.join("\n"), {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  },
);

let home = "";
let savedHome: string | undefined;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-source-order-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-order-test\n");
  writeFileSync(
    join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: "http://iris-proxy.test",
      monthlyCapUsd: 5,
      defaultModel: "venice/good",
    }),
  );
  cliCalls.length = 0;
  poolCalls.length = 0;
  cliReplyFor = (onlyLeg) =>
    onlyLeg === "antigravity"
      ? { model: "antigravity/cli", text: "Answered by Antigravity." }
      : null;
  mockLadder = {
    quota: {
      cursorLeft: null,
      groups: { "ag-claudegpt": 100, "ag-gemini": 100 },
      claudeOn: true,
      antiOn: true,
      grokOn: false,
      poolOn: true,
      poolLeft: 10,
      poolModels: ["venice/good"],
    },
    sourceOrder: ["leg:antigravity", "leg:claude", "pool"],
  };
  clearProviderHolds();
  vi.stubGlobal("fetch", fakeFetch);
  await probePoolStatus({ fresh: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("bots honor manual legOrder and legOrderAuto", () => {
  it("tries Antigravity before Venice pool for a PM/orchestrator bot when sourceOrder puts it first", async () => {
    const bot = saveBot({
      name: "Argus Test",
      systemPrompt: "You coordinate repos.",
      mode: "chat",
      isOrchestrator: true,
      approval: "turbo",
    });
    const res = await runBotTurn({
      bot,
      text: "Check status across repos",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
    });
    if (!res.ok) throw new Error(res.error);
    expect(res.reply.model).toBe("antigravity/cli");
    expect(cliCalls[0]?.onlyLeg).toBe("antigravity");
    expect(poolCalls).toEqual([]);
  });

  it("falls through from Antigravity to Claude then Venice pool when earlier sources return null", async () => {
    cliReplyFor = () => null;
    const bot = saveBot({
      name: "Argus Fallthrough",
      systemPrompt: "You coordinate repos.",
      mode: "chat",
      isOrchestrator: true,
      approval: "turbo",
    });
    const res = await runBotTurn({
      bot,
      text: "Check status across repos",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
    });
    if (!res.ok) throw new Error(res.error);
    expect(cliCalls.slice(0, 2).map((c) => c.onlyLeg)).toEqual(["antigravity", "claude"]);
    expect(poolCalls.length).toBeGreaterThan(0);
    expect(res.reply.text).toBe("Pool reply.");
  });

  it("keeps pool ahead of CLI for PM bots in Auto mode (no manual sourceOrder)", async () => {
    mockLadder = {
      quota: {
        cursorLeft: null,
        groups: { "ag-claudegpt": 100, "ag-gemini": 100 },
        claudeOn: true,
        antiOn: true,
        grokOn: false,
        poolOn: true,
        poolLeft: 10,
        poolModels: ["venice/good"],
      },
    };
    const bot = saveBot({
      name: "Argus Auto",
      systemPrompt: "You coordinate repos.",
      mode: "chat",
      isOrchestrator: true,
      approval: "turbo",
    });
    const res = await runBotTurn({
      bot,
      text: "Check status across repos",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
    });
    if (!res.ok) throw new Error(res.error);
    expect(poolCalls.length).toBeGreaterThan(0);
    expect(cliCalls).toEqual([]);
  });
});
