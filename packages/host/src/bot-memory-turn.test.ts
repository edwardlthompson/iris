import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { listBots, saveBot } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";

type Call = { model: string; messages: Array<{ role: string; content?: unknown }> };

/** Every model call the pool sends in this test, in order. */
const calls: Call[] = [];
/** When set, the next model call asks for save_memory with this note. */
let saveNote: string | null = null;

function sse(lines: string[]): Response {
  return new Response(lines.join("\n"), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

/** An answer streamed as text deltas. */
function answer(model: string, text: string): Response {
  return sse([
    `data: ${JSON.stringify({ model, choices: [{ delta: { content: text } }] })}`,
    "",
    `data: ${JSON.stringify({ model, choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })}`,
    "",
    "data: [DONE]",
    "",
  ]);
}

/** A model call that asks for one tool, streamed as a tool-call delta. */
function askTool(model: string, name: string, args: Record<string, string>): Response {
  const call = {
    index: 0,
    id: "call_0",
    type: "function",
    function: { name, arguments: JSON.stringify(args) },
  };
  return sse([
    `data: ${JSON.stringify({ model, choices: [{ delta: { tool_calls: [call] } }] })}`,
    "",
    `data: ${JSON.stringify({ model, choices: [{ delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })}`,
    "",
    "data: [DONE]",
    "",
  ]);
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/** Stands in for fetch, so no request leaves the test. */
const fakeFetch = vi.fn(
  async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    if (String(input).endsWith("/v1/models")) return json({ data: [{ id: "venice/good" }] });
    // A free bot's browser tool probes the local debug ports. Those are not model calls: no browser is open here.
    if (String(input).endsWith("/json/list")) return new Response("", { status: 404 });
    const body = JSON.parse(String(init?.body ?? "{}")) as Call;
    calls.push({ model: body.model, messages: body.messages });
    // A tool result in the messages means the tool has run, so the model answers in text.
    const toolHasRun = body.messages.some((m) => m.role === "tool");
    if (saveNote !== null && !toolHasRun) {
      const note = saveNote;
      saveNote = null;
      return askTool(body.model, "save_memory", { note });
    }
    return answer(body.model, "Noted.");
  },
);

// The subscription and Ollama fallbacks would probe this computer's real tools. Tests answer "no" here.
vi.mock("./bot-fallback-legs.js", () => ({
  askCliLegs: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askOllamaDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askLlamacppDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
}));

describe("a chat bot's save_memory note reaches its next prompt, and the repo memory stays as it was", () => {
  let turnHome = "";
  let savedHome: string | undefined;
  let savedKey: string | undefined;
  let savedVenice: string | undefined;

  beforeEach(async () => {
    turnHome = mkdtempSync(join(tmpdir(), "iris-bot-memory-turn-"));
    savedHome = process.env.IRIS_HOME;
    savedKey = process.env.LITELLM_MASTER_KEY;
    savedVenice = process.env.VENICE_API_KEY;
    process.env.IRIS_HOME = turnHome;
    delete process.env.LITELLM_MASTER_KEY;
    // No Venice key, so a fallback to Venice cannot reach the real API from a test.
    delete process.env.VENICE_API_KEY;
    writeFileSync(join(turnHome, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-memory-test\n");
    writeFileSync(
      join(turnHome, "pool.json"),
      JSON.stringify({
        enabled: true,
        proxyUrl: "http://iris-proxy.test",
        monthlyCapUsd: 5,
        defaultModel: "venice/good",
      }),
    );
    calls.length = 0;
    saveNote = null;
    fakeFetch.mockClear();
    vi.stubGlobal("fetch", fakeFetch);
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
    rmSync(turnHome, { recursive: true, force: true });
  });

  it("after save_memory, the bot's own file keeps the note, the next prompt has it, and the repo memory is unchanged", async () => {
    const bot = saveBot({
      name: "Tea",
      systemPrompt: "Be brief.",
      mode: "chat",
      model: "venice/good",
    });
    const repoDir = join(turnHome, "repo-memory");
    const repoText = () =>
      existsSync(repoDir)
        ? readdirSync(repoDir)
            .map((f) => readFileSync(join(repoDir, f), "utf8"))
            .join("\n")
        : "";
    const repoBefore = repoText();

    saveNote = "Prefers short answers";
    const first = await runBotTurn({
      bot,
      text: "Remember that I like short answers",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
    });
    if (!first.ok) throw new Error(first.error);

    // The spec path for a chat bot's notes: IRIS_HOME/bot-memory/<botId>.md.
    const botFile = join(turnHome, "bot-memory", `${bot.id}.md`);
    expect(existsSync(botFile) ? readFileSync(botFile, "utf8") : "").toContain(
      "Prefers short answers",
    );

    const second = await runBotTurn({
      bot,
      text: "How are you?",
      chain: [bot.id],
      budget: newBotCallBudget(),
      listBots,
      onPeer: () => {},
    });
    if (!second.ok) throw new Error(second.error);
    // The note also sits in the saved thread, so only the system prompt proves it was injected.
    // With tools on the request, the system text is wrapped in a cache-control block: read its text.
    const raw = calls.at(-1)?.messages[0]?.content;
    const system = Array.isArray(raw)
      ? raw.map((part: { text?: string }) => part.text ?? "").join("")
      : typeof raw === "string"
        ? raw
        : "";
    expect(system).toContain("Prefers short answers");

    expect(repoText()).toBe(repoBefore);
  });
});
