import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readBotThread } from "./bot-threads.js";
import { saveBot, saveSchedule } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";
import { executeSchedule, startScheduleLoop } from "./schedule-runner.js";

/**
 * A stub LiteLLM proxy. Each completion is counted. The first one asks for the tool in `script`; the next one answers
 * "done". Each tool result it is sent is kept.
 */
let server: Server;
let port = 0;
let script: { name: string; args: Record<string, unknown> } = { name: "list_bots", args: {} };
let completions = 0;
let toolResults: string[] = [];

function answer(req: IncomingMessage, res: ServerResponse): void {
  // Close each connection after its answer. A kept-alive socket that the stub closes as the next request is sent
  // fails with "fetch failed" under load.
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
    completions += 1;
    const body = JSON.parse(raw) as { messages: Array<{ role: string; content?: string }> };
    const results = body.messages.filter((m) => m.role === "tool");
    for (const r of results) toolResults.push(String(r.content ?? ""));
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
  home = mkdtempSync(join(tmpdir(), "iris-schedule-hold-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key here. A turn the pool cannot answer falls back to Venice, and a test must never reach the real API.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-schedule-test\n");
  writeFileSync(
    join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/x",
    }),
  );
  // The probe of the stub has a 1.5-second limit, which a loaded test run can miss. Retry until it answers, so each
  // turn in the test reads the cached model list.
  await vi.waitFor(
    async () => {
      expect((await probePoolStatus({ fresh: true })).connected).toBe(true);
    },
    { timeout: 15_000 },
  );
  completions = 0;
  toolResults = [];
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

describe("a scheduled run holds at a step that needs approval", () => {
  it("the step does not run, the run stops, and the thread says it was held", async () => {
    script = { name: "web_fetch", args: { url: "https://example.com/held" } };
    const bot = saveBot({ name: "Brief", systemPrompt: "Brief.", mode: "chat", model: "venice/x" });
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "Look at the news",
      botId: bot.id,
      mode: "chat",
    });
    const res = await executeSchedule(sched);
    expect(res.ok).toBe(true);
    expect(res.text).toContain("Held for approval");
    expect(completions).toBe(1);
    expect(toolResults).toEqual([]);
    expect(readBotThread(bot.id).at(-1)?.text).toContain("Held for approval");
  });

  it("a scheduled run with no step that needs approval runs to the end", async () => {
    script = { name: "list_bots", args: {} };
    const bot = saveBot({ name: "Brief", systemPrompt: "Brief.", mode: "chat", model: "venice/x" });
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "Who is here?",
      botId: bot.id,
      mode: "chat",
    });
    const res = await executeSchedule(sched);
    expect(res).toEqual({ ok: true, text: "done" });
    expect(completions).toBe(2);
    expect(readBotThread(bot.id).at(-1)).toMatchObject({
      role: "schedule",
      text: "done",
      ok: true,
    });
  });

  it("a scheduled run that makes a document keeps the document in its thread", async () => {
    script = {
      name: "create_document",
      args: { kind: "csv", title: "Numbers", sheets: [{ name: "N", columns: ["x"], rows: [[1]] }] },
    };
    // Auto asks before commands, network, delete and move. A document is an edit, so the run reaches its end.
    const bot = saveBot({
      name: "Brief",
      systemPrompt: "Brief.",
      mode: "chat",
      model: "venice/x",
      approval: "auto",
    });
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "Make the numbers sheet",
      botId: bot.id,
      mode: "chat",
    });
    const res = await executeSchedule(sched);
    expect(res).toEqual({ ok: true, text: "done" });
    expect(
      readBotThread(bot.id)
        .at(-1)
        ?.attachments?.map((a) => a.filename),
    ).toEqual(["Numbers.csv"]);
  }, 60_000); // A run that outlives its budget keeps calling the stub model into the next test, which counts those calls.

  it("a repo schedule with no repo chosen does not run at all", async () => {
    const sched = saveSchedule({
      name: "Patrol",
      cron: "0 6 * * *",
      prompt: "Check the repo",
      mode: "repo",
    });
    const res = await executeSchedule(sched);
    expect(res.ok).toBe(false);
    expect(completions).toBe(0);
  });

  it("a missed time is caught up once, and the thread says it was caught up", async () => {
    script = { name: "list_bots", args: {} };
    const bot = saveBot({ name: "Brief", systemPrompt: "Brief.", mode: "chat", model: "venice/x" });
    const sched = saveSchedule({
      name: "Morning",
      cron: "0 7 * * *",
      prompt: "Who is here?",
      botId: bot.id,
      mode: "chat",
    });
    const res = await executeSchedule(sched, undefined, {
      caughtUpFrom: new Date(2026, 11, 4, 7, 0),
    });
    expect(res).toEqual({ ok: true, text: "done" });
    expect(completions).toBe(2);
    expect(readBotThread(bot.id).at(-1)?.why).toContain(
      "Caught up: this run was due at 2026-12-04 07:00",
    );
  });
});

describe("the schedule loop catches up a missed time once", () => {
  it("a schedule switched on before a missed minute runs once when the loop starts", async () => {
    script = { name: "list_bots", args: {} };
    const bot = saveBot({ name: "Brief", systemPrompt: "Brief.", mode: "chat", model: "venice/x" });
    // Every minute, switched on five minutes ago, never run: the previous minute was missed and is caught up.
    writeFileSync(
      join(home, "schedules.json"),
      JSON.stringify([
        {
          id: "every-minute",
          name: "Every minute",
          cron: "* * * * *",
          prompt: "Who is here?",
          botId: bot.id,
          mode: "chat",
          notifyOn: "always",
          enabled: true,
          enabledAt: Date.now() - 5 * 60_000,
        },
      ]),
    );
    const stop = startScheduleLoop(undefined, {
      startKeepAwake: () => ({ active: false, stop: () => undefined }),
    });
    try {
      await vi.waitFor(() => expect(readBotThread(bot.id).at(-1)?.why).toContain("Caught up"), {
        timeout: 15_000,
      });
      expect(completions).toBe(2);
      expect(readBotThread(bot.id).filter((e) => e.role === "schedule")).toHaveLength(1);
    } finally {
      stop();
    }
  });
});
