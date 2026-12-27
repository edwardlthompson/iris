import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { selectBestBotModel } from "./bot-router.js";
import { readBotThread } from "./bot-threads.js";
import { listBots, saveBot, saveSchedule } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";
import { executeSchedule } from "./schedule-runner.js";

// Each test sets the router's pick, so the candidate order is known.
vi.mock("./bot-router.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-router.js")>()),
  selectBestBotModel: vi.fn(),
}));

/** The model the pool falls back to last. The proxy sees it without the pool prefix. */
const LAST_RESORT = "venice/openai-gpt-54-mini";

/** The models the stub proxy refuses with HTTP 400. Each test sets it. */
let refused = new Set<string>(["venice/bad"]);

let server: Server;
let port = 0;

/**
 * A stub LiteLLM proxy. A refused model gets HTTP 400 with a short error body, as an upstream refusal comes back.
 * Any other model streams the answer "done" as server-sent events, so the first token can be timed.
 */
function answer(req: IncomingMessage, res: ServerResponse): void {
  // Close each connection after its answer. A kept-alive socket that the stub closes as the next request is sent
  // fails with "fetch failed" under load.
  res.setHeader("connection", "close");
  if (req.url === "/v1/models") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "venice/bad" }] }));
    return;
  }
  if (req.url !== "/v1/chat/completions") {
    res.writeHead(404);
    res.end();
    return;
  }
  let raw = "";
  req.on("data", (chunk: Buffer) => {
    raw += chunk.toString("utf8");
  });
  req.on("end", () => {
    const { model } = JSON.parse(raw) as { model: string };
    if (refused.has(model)) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: `upstream refused ${model}` } }));
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(
      [
        `data: ${JSON.stringify({ model, choices: [{ delta: { content: "done" } }] })}`,
        "",
        `data: ${JSON.stringify({ model, choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })}`,
        "",
        "data: [DONE]",
        "",
      ].join("\n"),
    );
  });
}

beforeAll(async () => {
  server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  port = (server.address() as { port: number }).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

let home = "";
let savedHome: string | undefined;
let savedKey: string | undefined;
let savedVenice: string | undefined;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "iris-bot-timing-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key: a turn that every candidate refuses must not reach the real Venice API from a test.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-timing-test\n");
  writeFileSync(
    join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/good",
    }),
  );
  // The probe of the stub has a 1.5-second limit, which a loaded test run can miss. Retry until it answers.
  await vi.waitFor(
    async () => {
      expect((await probePoolStatus({ fresh: true })).connected).toBe(true);
    },
    { timeout: 15_000 },
  );
  refused = new Set(["venice/bad"]);
  vi.mocked(selectBestBotModel).mockReset();
  vi.mocked(selectBestBotModel).mockResolvedValue({
    modelId: "pool:venice/bad",
    archetype: "chat",
    reason: "Picked for the test",
  });
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVenice === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVenice;
  rmSync(home, { recursive: true, force: true });
});

/** A chat bot with no pinned model, so the router's pick and its fallbacks decide the candidates. */
function plainBot() {
  return saveBot({ name: "Eye", systemPrompt: "Be brief.", mode: "chat" });
}

function turn() {
  const bot = plainBot();
  return runBotTurn({
    bot,
    text: "Hello",
    chain: [bot.id],
    budget: newBotCallBudget(),
    listBots,
    onPeer: () => {},
  });
}

// The subscription and Ollama fallbacks would probe this computer's real tools. Tests answer "no" here.
vi.mock("./bot-fallback-legs.js", () => ({
  askCliLegs: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askOllamaDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
  askLlamacppDirect: vi.fn(async () => ({ ok: false, error: "fallbacks are off in tests" })),
}));
// The ladder's command-line legs would run this computer's real CLIs (Cursor, Grok). Tests answer "no" here.
vi.mock("./bot-cli-fallback.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./bot-cli-fallback.js")>()),
  tryBotCliFallback: vi.fn(async () => null),
}));

describe("a bot reply records how it was reached", () => {
  it("a candidate the proxy refuses with HTTP 400 is recorded, and the next candidate answers", async () => {
    const res = await turn();
    if (!res.ok) throw new Error(res.error);
    const { timing } = res.reply;
    expect(timing.picked).toBe("venice/bad");
    expect(timing.attempts).toHaveLength(2);
    expect(timing.attempts[0]).toMatchObject({ model: "venice/bad", ok: false, httpStatus: 400 });
    expect(timing.attempts[0]?.detail).toContain("upstream refused venice/bad");
    expect(timing.attempts[1]).toMatchObject({ model: LAST_RESORT, ok: true });
    expect(timing.answered).toBe(LAST_RESORT);
    expect(res.reply.model).toBe(LAST_RESORT);
    // The refused call is sent once more without tools, then the last resort is called once.
    expect(timing.modelCalls).toBe(3);
    expect(timing.firstTokenMs).toBeGreaterThanOrEqual(0);
    expect(timing.totalMs).toBeGreaterThanOrEqual(timing.firstTokenMs ?? 0);
  });

  it("a candidate that answers first is the only attempt", async () => {
    vi.mocked(selectBestBotModel).mockResolvedValueOnce({
      modelId: "pool:venice/good",
      archetype: "chat",
      reason: "Picked for the test",
    });
    const res = await turn();
    if (!res.ok) throw new Error(res.error);
    const { timing } = res.reply;
    expect(timing.attempts).toHaveLength(1);
    expect(timing.attempts[0]).toMatchObject({ model: "venice/good", ok: true });
    expect(timing.picked).toBe("venice/good");
    expect(timing.answered).toBe("venice/good");
    expect(timing.modelCalls).toBe(1);
    expect(timing.toolSteps).toBe(0);
  });

  it("a turn that no model answers keeps each refusal with its status", async () => {
    refused = new Set(["venice/bad", LAST_RESORT]);
    const res = await turn();
    if (res.ok) throw new Error("expected every candidate to be refused");
    expect(res.error).toContain("Venice could not answer");
    expect(res.timing?.attempts.map((a) => a.httpStatus)).toEqual([400, 400]);
    expect(res.timing?.answered).toBeUndefined();
  });

  it("a scheduled run keeps the same timing on its thread entry", async () => {
    const bot = plainBot();
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "Who is here?",
      botId: bot.id,
      mode: "chat",
    });
    const res = await executeSchedule(sched);
    expect(res.ok).toBe(true);
    const entry = readBotThread(bot.id).at(-1);
    expect(entry?.role).toBe("schedule");
    expect(entry?.timing?.attempts).toHaveLength(2);
    expect(entry?.timing?.attempts[0]?.httpStatus).toBe(400);
    expect(entry?.timing?.answered).toBe(LAST_RESORT);
  });
});
