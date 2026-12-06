import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newBotCallBudget } from "./bot-peers.js";
import { runBotTurn } from "./bot-run.js";
import { listBots, saveBot } from "./bots-schedules.js";
import { probePoolStatus } from "./pool-runtime.js";

/**
 * A stub LiteLLM proxy. It keeps the body of each completion it is sent, and answers "done" without a tool call.
 */
type Completion = { messages: Array<{ role: string; content: unknown }> };

let server: Server;
let port = 0;
let requests: Completion[] = [];
/** When set, a model call that carries a picture is refused with HTTP 400, as a text-only model refuses it. */
let refuseImages = false;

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
    requests.push(JSON.parse(raw) as Completion);
    if (refuseImages && raw.includes("image_url")) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "This model does not accept images." } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        model: "venice/x",
        choices: [{ message: { role: "assistant", content: "done" }, finish_reason: "stop" }],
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
  home = mkdtempSync(join(tmpdir(), "iris-bot-images-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key: a turn the pool cannot answer must not reach the real Venice API from a test.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-images-test\n");
  writeFileSync(
    join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/x",
    }),
  );
  // The probe of the stub has a 1.5-second limit, which a loaded test run can miss. Retry until it answers.
  await vi.waitFor(
    async () => {
      expect((await probePoolStatus({ fresh: true })).connected).toBe(true);
    },
    { timeout: 15_000 },
  );
  requests = [];
  refuseImages = false;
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

/** A small picture, as base64. */
const PICTURE = "iVBORw0KGgo=";

function pictures(count: number): Array<{ data: string; name: string; type: string }> {
  return Array.from({ length: count }, (_, i) => ({
    data: PICTURE,
    name: `picture-${i}.png`,
    type: "image/png",
  }));
}

function turn(images?: Array<{ data: string; name?: string; type?: string }>) {
  const bot = saveBot({
    name: "Eye",
    systemPrompt: "Describe pictures.",
    mode: "chat",
    model: "venice/x",
  });
  return runBotTurn({
    bot,
    text: "What is in these?",
    images,
    chain: [bot.id],
    budget: newBotCallBudget(),
    listBots,
    onPeer: () => {},
  });
}

/** The content of the last user message the model was sent in the first completion. */
function sentToModel(): unknown {
  return requests[0]?.messages.filter((m) => m.role === "user").at(-1)?.content;
}

describe("pictures sent to a bot reach the model as input", () => {
  it("one picture gives one image part in the request", async () => {
    const res = await turn(pictures(1));
    expect(res.ok).toBe(true);
    const parts = sentToModel() as Array<{ type: string; text?: string }>;
    expect(parts.filter((p) => p.type === "image_url")).toHaveLength(1);
    expect(parts[0]?.type).toBe("text");
    expect(parts[0]?.text).toContain("What is in these?");
  });

  it("five pictures give four image parts", async () => {
    const res = await turn(pictures(5));
    expect(res.ok).toBe(true);
    const parts = sentToModel() as Array<{ type: string }>;
    expect(parts.filter((p) => p.type === "image_url")).toHaveLength(4);
  });

  it("with no pictures the message is plain text", async () => {
    const res = await turn();
    expect(res.ok).toBe(true);
    expect(typeof sentToModel()).toBe("string");
    expect(sentToModel() as string).toContain("What is in these?");
  });

  it("a model that refuses pictures is asked again with the text alone", async () => {
    refuseImages = true;
    const res = await turn(pictures(1));
    expect(res.ok).toBe(true);
    // The first request carries the picture. The answer comes from the last request, which has the text alone.
    expect(JSON.stringify(requests[0])).toContain("image_url");
    expect(JSON.stringify(requests.at(-1))).not.toContain("image_url");
    expect(JSON.stringify(requests.at(-1))).toContain("What is in these?");
  });
});
