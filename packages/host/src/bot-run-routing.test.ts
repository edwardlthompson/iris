import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { clearProviderHolds } from "./bot-provider-holds.js";
import { askOllamaDirect } from "./bot-fallback-legs.js";
import { measuredFirstToken, selectBestBotModel } from "./bot-router.js";
import { listBots, saveBot, type IrisBot } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";

// The subscription and Ollama fallbacks would probe this computer's real tools. Tests answer "no" here.
vi.mock("./bot-fallback-legs.js", () => ({
  askCliLegs: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askOllamaDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askLlamacppDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
}));

// The router's first pick is replaced, so each test decides it. The candidate filters (failures) are the real ones.
vi.mock("./bot-router.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-router.js")>()),
  selectBestBotModel: vi.fn(),
}));

/** The model the pool falls back to last. The proxy sees it without the pool prefix. */
const LAST_RESORT = "venice/openai-gpt-54-mini";
/** A model the stub proxy refuses with HTTP 400. The router's default pick is this model, so it comes first. */
const BAD = "venice/bad";

type Call = { model: string; tools: boolean; messages: Array<{ role: string }> };

let calls: Call[] = [];
/** The stub's answer to each model call. Each test sets it. */
let answerFor: (call: Call) => Response | Promise<Response> = (call) =>
  streamed(call.model, "done");

/** Stands in for fetch, so no request leaves the test. The model list and each model call are answered here. */
const fakeFetch = vi.fn(
  async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    if (String(input).endsWith("/v1/models")) return json({ data: [{ id: "venice/good" }] });
    // A free bot's browser tool probes the local debug ports. Those are not model calls: no browser is open here.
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

/** An answer that streams its text as server-sent events. */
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

/** An answer the proxy refuses, as a model does when it rejects a request. */
function refused(): Response {
  return new Response("The model does not take this request.", { status: 400 });
}

let home = "";
let savedHome: string | undefined;
let savedKey: string | undefined;
let savedVenice: string | undefined;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-routing-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key, so a fallback to Venice cannot reach the real API from a test.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-routing-test\n");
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
  vi.mocked(selectBestBotModel).mockReset();
  vi.mocked(selectBestBotModel).mockImplementation(async ({ pinnedModel }) => ({
    modelId: `pool:${pinnedModel || BAD}`,
    archetype: "chat",
    reason: "Picked for the test",
  }));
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

/** A chat bot. Pass a model to pin it; leave it out and the router's pick decides the candidates. */
function chatBot(name: string, model?: string, systemPrompt = "Be brief."): IrisBot {
  return saveBot({ name, systemPrompt, mode: "chat", ...(model ? { model } : {}) });
}

function turnFor(bot: IrisBot, text = "Hello") {
  return runBotTurn({
    bot,
    text,
    chain: [bot.id],
    budget: newBotCallBudget(),
    listBots,
    onPeer: () => {},
  });
}

describe("a casual message is routed as chat, whatever the persona says", () => {
  it("a research-flavored persona does not make a casual message research", async () => {
    const real = await vi.importActual<typeof import("./bot-router.js")>("./bot-router.js");
    vi.mocked(selectBestBotModel).mockImplementationOnce(real.selectBestBotModel);
    const bot = chatBot("Brief", undefined, "You are a daily news and headlines briefing bot.");
    const res = await turnFor(bot, "hi, how was your weekend?");
    if (!res.ok) throw new Error(res.error);
    expect(await vi.mocked(selectBestBotModel).mock.results[0]?.value).toMatchObject({
      archetype: "chat",
    });
  });
});

describe("a model that is refused three times in an hour is not tried first", () => {
  it("after three 400s from a model, that model is not first", async () => {
    answerFor = (call) => (call.model === BAD ? refused() : streamed(call.model, "Answered."));
    const bot = chatBot("Eye");
    for (let i = 0; i < 3; i += 1) {
      const res = await turnFor(bot, `Question ${i}`);
      if (!res.ok) throw new Error(res.error);
      expect(res.reply.text).toBe("Answered.");
    }
    const before = calls.length;
    const res = await turnFor(bot, "Question 4");
    if (!res.ok) throw new Error(res.error);
    const fourth = calls.slice(before);
    expect(fourth[0]?.model).toBe(LAST_RESORT);
    expect(fourth.some((c) => c.model === BAD)).toBe(false);
  });

  it("a pinned model is still asked after three 400s, since it is the bot's only model", async () => {
    answerFor = () => refused();
    const bot = chatBot("Pinned", BAD);
    for (let i = 0; i < 3; i += 1) await turnFor(bot, `Question ${i}`);
    const before = calls.length;
    await turnFor(bot, "Question 4");
    expect(calls.slice(before)[0]?.model).toBe(BAD);
  });
});

describe("the first-token time of a reply is kept for ordering", () => {
  it("a finished reply records how long its model took to send the first token", async () => {
    const bot = chatBot("Eye", "venice/good");
    const res = await turnFor(bot, "Hello");
    if (!res.ok) throw new Error(res.error);
    expect(measuredFirstToken("venice/good")).toBeDefined();
  });
});

describe("a spent provider does not end the reply", () => {
  it("a Venice balance that is spent holds Venice, and the local model answers", async () => {
    answerFor = (call) =>
      call.model.startsWith("venice/")
        ? new Response("Venice balance is exhausted ($0.00 USD / 0.00 DIEM).", { status: 402 })
        : streamed(call.model, "done");
    vi.mocked(askOllamaDirect).mockResolvedValueOnce({
      ok: true,
      text: "Local answer.",
      model: "ollama/qwen2.5-coder:14b",
    });
    const bot = chatBot("Spent", "venice/good");
    const res = await turnFor(bot, "Hello");
    if (!res.ok) throw new Error(res.error);
    expect(res.reply.text).toBe("Local answer.");
    expect(res.reply.model).toBe("ollama/qwen2.5-coder:14b");
    // The next reply does not ask Venice again while its hold lasts.
    const before = calls.length;
    vi.mocked(askOllamaDirect).mockResolvedValueOnce({
      ok: true,
      text: "Again.",
      model: "ollama/m",
    });
    const second = await turnFor(bot, "Again");
    if (!second.ok) throw new Error(second.error);
    expect(calls.slice(before).some((c) => c.model.startsWith("venice/"))).toBe(false);
  });
});
