import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { appendBotThread } from "./bot-threads.js";
import { listBots, saveBot, saveSchedule, type IrisBot } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";
import { executeSchedule } from "./schedule-runner.js";

/**
 * A stub LiteLLM proxy that keeps the raw body of every chat request. The first completion of a turn asks for the tool in
 * `script`; the next one answers "done".
 */
let server: Server;
let port = 0;
let script: { name: string; args: Record<string, unknown> } = { name: "list_bots", args: {} };
let requests: string[] = [];

function answer(req: IncomingMessage, res: ServerResponse): void {
  // Close each connection after its answer, so a kept-alive socket cannot fail under load.
  res.setHeader("connection", "close");
  if (req.url === "/v1/models") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "venice/x" }] }));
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
    requests.push(raw);
    const body = JSON.parse(raw) as { messages: Array<{ role: string; content?: string }> };
    const results = body.messages.filter((m) => m.role === "tool");
    const message = results.length
      ? { role: "assistant", content: "done" }
      : {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: { name: script.name, arguments: JSON.stringify(script.args) },
            },
          ],
        };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        model: "venice/x",
        choices: [{ message, finish_reason: results.length ? "stop" : "tool_calls" }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      }),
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
  home = mkdtempSync(join(tmpdir(), "iris-schedule-no-replay-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key here: a test must never reach the real API.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-no-replay-test\n");
  writeFileSync(
    join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/x",
    }),
  );
  await vi.waitFor(
    async () => {
      expect((await probePoolStatus({ fresh: true })).connected).toBe(true);
    },
    { timeout: 15_000 },
  );
  requests = [];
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

/** One turn the owner types in the bot's chat (not a scheduled run). */
async function ownerTurn(bot: IrisBot, text: string): Promise<void> {
  const res = await runBotTurn({
    bot,
    text,
    chain: [bot.id],
    budget: newBotCallBudget(),
    listBots,
    onPeer: () => {},
  });
  expect(res.ok).toBe(true);
}

describe("a scheduled run does not replay the bot's saved chat", () => {
  it("an earlier owner message is not in the scheduled run's request", async () => {
    script = { name: "list_bots", args: {} };
    const bot = saveBot({
      name: "Ledger",
      systemPrompt: "Keep the ledger.",
      mode: "chat",
      model: "venice/x",
    });
    await ownerTurn(bot, "OWNER-CHAT-MARKER-4471 the code word is heron");
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "SCHEDULED-PROMPT-XYZ count the entries",
      botId: bot.id,
      mode: "chat",
    });
    requests = [];

    const res = await executeSchedule(sched);

    expect(res.ok).toBe(true);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.some((r) => r.includes("OWNER-CHAT-MARKER-4471"))).toBe(false);
  });

  it("the last run's summary still reaches the scheduled run", async () => {
    script = { name: "list_bots", args: {} };
    const bot = saveBot({
      name: "Ledger",
      systemPrompt: "Keep the ledger.",
      mode: "chat",
      model: "venice/x",
    });
    await ownerTurn(bot, "OWNER-CHAT-MARKER-4471 the code word is heron");
    appendBotThread(bot.id, {
      role: "schedule",
      ok: true,
      text: "LAST-RUN-SUMMARY-MARKER-902 two new entries since yesterday",
    });
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "SCHEDULED-PROMPT-XYZ count the entries",
      botId: bot.id,
      mode: "chat",
    });
    requests = [];

    const res = await executeSchedule(sched);

    expect(res.ok).toBe(true);
    expect(requests.some((r) => r.includes("LAST-RUN-SUMMARY-MARKER-902"))).toBe(true);
  });

  it("a scheduled run leaves the owner's chat as it was", async () => {
    script = { name: "list_bots", args: {} };
    const bot = saveBot({
      name: "Ledger",
      systemPrompt: "Keep the ledger.",
      mode: "chat",
      model: "venice/x",
    });
    await ownerTurn(bot, "OWNER-CHAT-MARKER-4471 the code word is heron");
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "SCHEDULED-PROMPT-XYZ count the entries",
      botId: bot.id,
      mode: "chat",
    });
    await executeSchedule(sched);
    requests = [];

    await ownerTurn(bot, "OWNER-SECOND-TURN what did we settle?");

    // The owner's own history still reaches the bot, and the scheduled prompt was never written into it.
    expect(requests.some((r) => r.includes("OWNER-CHAT-MARKER-4471"))).toBe(true);
    expect(requests.some((r) => r.includes("SCHEDULED-PROMPT-XYZ"))).toBe(false);
  });
});
