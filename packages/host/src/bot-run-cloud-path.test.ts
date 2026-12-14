import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { clearProviderHolds } from "./bot-provider-holds.js";
import { askCliLegs, askOllamaDirect } from "./bot-fallback-legs.js";
import { tryBotCliFallback } from "./bot-cli-fallback.js";
import { selectBestBotModel } from "./bot-router.js";
import { listBots, saveBot, type IrisBot } from "./bots-schedules.js";
import { askVeniceDirect } from "./venice-direct.js";
import { probePoolStatus } from "./pool-runtime.js";

// Each fallback would reach a real tool or service. A cloud run must never reach them, and these mocks record that.
vi.mock("./bot-fallback-legs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-fallback-legs.js")>()),
  askCliLegs: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askOllamaDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
}));
vi.mock("./venice-direct.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./venice-direct.js")>()),
  askVeniceDirect: vi.fn(async () => ({ ok: false, error: "venice is off in tests" })),
}));
vi.mock("./bot-cli-fallback.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-cli-fallback.js")>()),
  tryBotCliFallback: vi.fn(async () => null),
}));

// The router would pick a model the proxy refuses. A cloud run ignores that pick, so the test would catch its use.
vi.mock("./bot-router.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-router.js")>()),
  selectBestBotModel: vi.fn(),
}));

type Call = { model: string; tools: boolean; messages: Array<{ role: string }> };

let calls: Call[] = [];
let answerFor: (call: Call) => Response | Promise<Response> = (call) =>
  streamed(call.model, "done");

const fakeFetch = vi.fn(
  async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    if (String(input).endsWith("/v1/models")) return json({ data: [{ id: "venice/good" }] });
    if (String(input).endsWith("/json/list")) return new Response("", { status: 404 });
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      model: string;
      tools?: unknown[];
      messages: Array<{ role: string }>;
    };
    const call: Call = {
      model: body.model,
      tools: Array.isArray(body.tools) && body.tools.length > 0,
      messages: body.messages,
    };
    calls.push(call);
    return answerFor(call);
  },
);

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function streamed(model: string, text: string): Response {
  const lines = [
    `data: ${JSON.stringify({ model, choices: [{ delta: { content: text } }] })}`,
    "",
    `data: ${JSON.stringify({ model, choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })}`,
    "",
    "data: [DONE]",
    "",
  ];
  return new Response(lines.join("\n"), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function refused(): Response {
  return new Response("The model does not take this request.", { status: 400 });
}

let home = "";
let savedHome: string | undefined;
let savedKey: string | undefined;
let savedVenice: string | undefined;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-cloud-path-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-cloud-path-test\n");
  writeFileSync(
    join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: "http://iris-proxy.test",
      monthlyCapUsd: 5,
      defaultModel: "venice/good",
    }),
  );
  calls = [];
  clearProviderHolds();
  answerFor = (call) => streamed(call.model, "done");
  vi.stubGlobal("fetch", fakeFetch);
  fakeFetch.mockClear();
  vi.mocked(askCliLegs).mockClear();
  vi.mocked(askOllamaDirect).mockClear();
  vi.mocked(askVeniceDirect).mockClear();
  vi.mocked(tryBotCliFallback).mockClear();
  vi.mocked(selectBestBotModel).mockReset();
  vi.mocked(selectBestBotModel).mockResolvedValue({
    modelId: "pool:venice/bad",
    archetype: "chat",
    reason: "Picked for the test",
  });
  await probePoolStatus({ fresh: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVenice === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVenice;
  rmSync(home, { recursive: true, force: true });
});

function chatBot(name: string): IrisBot {
  return saveBot({ name, systemPrompt: "Be brief.", mode: "chat" });
}

describe("a scheduled bot run on its cloud path", () => {
  it("answers from the one cloud path it is given, and reports the reason it was given", async () => {
    const bot = chatBot("Cloud helper");
    const result = await runBotTurn({
      bot,
      text: "Hello",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
      cloudPath: { id: "pool:venice/good", reason: "Cloud mode · test path" },
    });
    expect(result.ok).toBe(true);
    expect(calls.map((c) => c.model)).toEqual(["venice/good"]);
    if (result.ok) expect(result.reply.why).toBe("Cloud mode · test path");
  });

  it("does not fall back when its path refuses: no other model, no Venice, no Ollama, no subscription leg", async () => {
    answerFor = (call) => (call.model === "venice/good" ? refused() : streamed(call.model, "done"));
    const bot = chatBot("Cloud helper");
    const result = await runBotTurn({
      bot,
      text: "Hello",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
      cloudPath: { id: "pool:venice/good", reason: "Cloud mode · test path" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Cloud run stopped/);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.model === "venice/good")).toBe(true);
    expect(askVeniceDirect).not.toHaveBeenCalled();
    expect(askOllamaDirect).not.toHaveBeenCalled();
    expect(askCliLegs).not.toHaveBeenCalled();
    expect(tryBotCliFallback).not.toHaveBeenCalled();
  });
});
