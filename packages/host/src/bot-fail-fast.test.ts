import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tryBotCliFallback } from "./bot-cli-fallback.js";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { selectBestBotModel } from "./bot-router.js";
import { listBots, saveBot, type IrisBot } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";

// The router is replaced, so each test decides the candidate order. A pinned bot keeps its model, as the router does.
// A free chat bot lists the local repos before its model call. Here the list is empty, so no git or disk I/O runs
// under the fake clock.
vi.mock("./cross-repo.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cross-repo.js")>()),
  listLocalReadableRepos: vi.fn(async () => []),
}));
vi.mock("./bot-cli-fallback.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-cli-fallback.js")>()),
  tryBotCliFallback: vi.fn(async () => undefined),
}));
vi.mock("./bot-router.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-router.js")>()),
  selectBestBotModel: vi.fn(),
}));

/** The model the pool falls back to last. The proxy sees it without the pool prefix. */
const LAST_RESORT = "venice/openai-gpt-54-mini";

/** One model call the pool sent to the stub proxy. */
type Call = {
  model: string;
  tools: boolean;
  messages: Array<{ role: string }>;
  signal: AbortSignal | undefined;
};

let calls: Call[] = [];
/** The stub's answer to each model call. Each test sets it. */
let answerFor: (call: Call) => Response | Promise<Response> = (call) =>
  streamed(call.model, "done");
/** When true, the model-list probe fails, as it does when the proxy is down. */
let probeFails = false;

/** Stands in for fetch, so no request leaves the test. The model list and each model call are answered here. */
const fakeFetch = vi.fn(
  async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    if (String(input).endsWith("/v1/models")) {
      if (probeFails) throw new TypeError("fetch failed");
      return json({ data: [{ id: "venice/good" }] });
    }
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
      signal: init?.signal ?? undefined,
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

/** An answer that asks for the given tools, and nothing else. */
function askTools(model: string, requests: Array<{ name: string; args: Record<string, unknown> }>) {
  return json({
    model,
    choices: [
      {
        message: {
          role: "assistant",
          content: "",
          tool_calls: requests.map((r, i) => ({
            id: `call_${i}`,
            type: "function",
            function: { name: r.name, arguments: JSON.stringify(r.args) },
          })),
        },
        finish_reason: "tool_calls",
      },
    ],
    usage: { prompt_tokens: 1, completion_tokens: 1 },
  });
}

/** A response that sends its headers and then no token. It ends only when the request is aborted. */
function silent(signal: AbortSignal | undefined): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener("abort", () =>
        controller.error(new DOMException("aborted", "AbortError")),
      );
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

/** A response that sends one token every 15 seconds, so it is never abandoned as silent. Aborting it fails the read. */
function trickling(signal: AbortSignal | undefined): Response {
  let timer: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      timer = setInterval(() => {
        controller.enqueue(
          enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "." } }] })}\n\n`),
        );
      }, 15_000);
      signal?.addEventListener("abort", () => {
        clearInterval(timer);
        controller.error(new TypeError("fetch failed"));
      });
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

let home = "";
let savedHome: string | undefined;
let savedKey: string | undefined;
let savedVenice: string | undefined;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-fail-fast-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key, so a fallback to Venice cannot reach the real API from a test.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-fail-fast-test\n");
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
  probeFails = false;
  answerFor = (call) => streamed(call.model, "done");
  vi.stubGlobal("fetch", fakeFetch);
  fakeFetch.mockClear();
  vi.mocked(selectBestBotModel).mockReset();
  vi.mocked(selectBestBotModel).mockImplementation(async ({ pinnedModel }) => ({
    modelId: `pool:${pinnedModel || "venice/bad"}`,
    archetype: "chat",
    reason: "Picked for the test",
  }));
  await probePoolStatus({ fresh: true });
});

afterEach(() => {
  vi.useRealTimers();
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
function chatBot(name: string, model?: string, approval?: "turbo"): IrisBot {
  return saveBot({
    name,
    systemPrompt: "Be brief.",
    mode: "chat",
    ...(model ? { model } : {}),
    ...(approval ? { approval } : {}),
  });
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

/** Lets the promise chains that are ready run. The fake clock does not move. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await vi.advanceTimersByTimeAsync(0);
}

describe("a model that sends no token does not hold a reply", () => {
  it("a model that sends no token is abandoned at 20 seconds, and the next candidate answers", async () => {
    answerFor = (call) =>
      call.model === "venice/silent" ? silent(call.signal) : streamed(call.model, "Answered.");
    vi.mocked(selectBestBotModel).mockResolvedValueOnce({
      modelId: "pool:venice/silent",
      archetype: "chat",
      reason: "Picked for the test",
    });
    vi.useFakeTimers();
    const pending = turnFor(chatBot("Eye"));
    await settle();
    expect(calls.map((c) => c.model)).toEqual(["venice/silent"]);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const res = await pending;
    if (!res.ok) throw new Error(res.error);
    expect(res.reply.text).toBe("Answered.");
    expect(res.reply.timing.attempts[0]).toMatchObject({ model: "venice/silent", ok: false });
    expect(res.reply.timing.attempts[0]?.detail).toContain("sent no token for 20 seconds");
    expect(res.reply.timing.answered).toBe(LAST_RESORT);
  });

  it("a chat turn that runs past 240 seconds is stopped, and no model call starts after the stop", async () => {
    answerFor = (call) => silent(call.signal);
    vi.useFakeTimers();
    const pending = turnFor(chatBot("Eye", "venice/silent"));
    let done = false;
    void pending.then(() => {
      done = true;
    });
    await settle();
    await vi.advanceTimersByTimeAsync(239_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const res = await pending;
    if (res.ok) throw new Error("expected the turn to be stopped");
    expect(res.error).toContain("longer than 240 seconds");
    const atStop = calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toHaveLength(atStop);
  });

  it("a chat turn past 240 seconds starts no CLI fallback after the stop", async () => {
    answerFor = (call) => silent(call.signal);
    vi.mocked(selectBestBotModel).mockResolvedValue({
      modelId: "pool:venice/silent",
      archetype: "chat",
      reason: "Picked for the test",
    });
    vi.useFakeTimers();
    const pending = turnFor(chatBot("Eye"));
    await settle();
    await vi.advanceTimersByTimeAsync(239_999);
    const cliBeforeCap = vi.mocked(tryBotCliFallback).mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);
    const res = await pending;
    if (res.ok) throw new Error("expected the turn to be stopped");
    expect(res.error).toContain("longer than 240 seconds");
    expect(vi.mocked(tryBotCliFallback).mock.calls.length).toBe(cliBeforeCap);
  });

  it("a model that keeps sending tokens is cut at 240 seconds, and no next candidate starts after the cut", async () => {
    answerFor = (call) => trickling(call.signal);
    vi.useFakeTimers();
    const pending = turnFor(chatBot("Eye", "venice/trickle"));
    await settle();
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(239_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const res = await pending;
    if (res.ok) throw new Error("expected the turn to be stopped");
    expect(res.error).toContain("longer than 240 seconds");
    const atStop = calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toHaveLength(atStop);
  });
});

describe("a failed model-list probe is not repeated for 30 seconds", () => {
  it("the failure is kept for 30 seconds, then the proxy is asked again", async () => {
    vi.useFakeTimers();
    probeFails = true;
    expect((await probePoolStatus({ fresh: true })).connected).toBe(false);
    const probes = () =>
      fakeFetch.mock.calls.filter(([url]) => String(url).endsWith("/v1/models")).length;
    const before = probes();
    vi.advanceTimersByTime(29_000);
    expect((await probePoolStatus()).connected).toBe(false);
    expect(probes()).toBe(before);
    probeFails = false;
    vi.advanceTimersByTime(2_000);
    expect((await probePoolStatus()).connected).toBe(true);
    expect(probes()).toBe(before + 1);
  });
});

describe("a chat bot's turn keeps full memory and bounded tool steps", () => {
  it("a chat bot keeps its full thread history up to the 500-message cap", async () => {
    const eye = chatBot("Eye", "venice/good");
    for (let i = 0; i < 6; i += 1) {
      const res = await turnFor(eye, `Question ${i}`);
      if (!res.ok) throw new Error(res.error);
    }
    // The system message, ten earlier messages (5 turns), and this question.
    expect(calls.at(-1)?.messages).toHaveLength(12);
  });

  it("a chat bot makes at most sixteen tool steps, then answers", async () => {
    answerFor = (call) =>
      call.tools
        ? askTools(call.model, [{ name: "list_bots", args: { step: calls.length } }])
        : streamed(call.model, "Summary.");
    const res = await turnFor(chatBot("Eye", "venice/good", "turbo"));
    if (!res.ok) throw new Error(res.error);
    expect(res.reply.text).toBe("Summary.");
    // Sixteen requests that ask for a tool, then the request for the summary.
    expect(calls.filter((c) => c.tools)).toHaveLength(16);
    expect(calls).toHaveLength(17);
  });
});

describe("peer questions in one step are asked together", () => {
  it("two peer questions in one step are both on their way before either answers", async () => {
    chatBot("Peer A", "venice/peer-a");
    chatBot("Peer B", "venice/peer-b");
    const lead = chatBot("Lead", "venice/lead", "turbo");
    answerFor = (call) => {
      if (call.model === "venice/lead") {
        return call.messages.some((m) => m.role === "tool")
          ? streamed(call.model, "Both answered.")
          : askTools(call.model, [
              { name: "ask_bot", args: { bot: "Peer A", message: "Question A" } },
              { name: "ask_bot", args: { bot: "Peer B", message: "Question B" } },
            ]);
      }
      // Each peer answers five seconds after it is asked.
      return new Promise<Response>((resolve) =>
        setTimeout(() => resolve(streamed(call.model, "Peer answer.")), 5_000),
      );
    };
    vi.useFakeTimers();
    const pending = turnFor(lead);
    await settle();
    expect(calls.map((c) => c.model).sort()).toEqual([
      "venice/lead",
      "venice/peer-a",
      "venice/peer-b",
    ]);
    await vi.advanceTimersByTimeAsync(5_000);
    const res = await pending;
    if (!res.ok) throw new Error(res.error);
    expect(res.reply.text).toBe("Both answered.");
  });
});

describe("a call that fails the same way three times ends the run", () => {
  it("the model is not called a fourth time, and the reply is the report", async () => {
    answerFor = (call) => askTools(call.model, [{ name: "edit_file", args: {} }]);
    vi.mocked(selectBestBotModel).mockResolvedValueOnce({
      modelId: "pool:venice/stubborn",
      archetype: "chat",
      reason: "Picked for the test",
    });
    // A turbo bot runs the call without asking, so the call reaches the tool and its failure is counted.
    const res = await turnFor(chatBot("Eye", undefined, "turbo"));
    if (!res.ok) throw new Error(res.error);
    expect(calls).toHaveLength(3);
    expect(res.reply.text).toMatch(/edit_file failed 3 times/);
  });
});
