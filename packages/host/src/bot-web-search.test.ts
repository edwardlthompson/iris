import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runPoolTurn } from "./pool-runtime.js";
import { webSearchDocs } from "./pool-web.js";

/**
 * A stub LiteLLM proxy on a local port. Each completion records the tool names the request offered. The first one
 * asks for the tool in `script`; the next one answers "done". Each tool result it is sent is kept.
 */
let server: Server;
let port = 0;
let script: { name: string; args: Record<string, string> } = { name: "web_search", args: {} };
let requestTools: string[][] = [];
let toolResults: string[] = [];

function answer(req: IncomingMessage, res: ServerResponse): void {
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
    const body = JSON.parse(raw) as {
      messages: Array<{ role: string; content?: string }>;
      tools?: Array<{ function: { name: string } }>;
    };
    requestTools.push((body.tools ?? []).map((t) => t.function.name));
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

let root = "";
let savedHome: string | undefined;
let savedKey: string | undefined;
let savedVenice: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-bot-web-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = root;
  delete process.env.LITELLM_MASTER_KEY;
  // No Venice key: a turn the pool cannot answer must not reach the real Venice API from a test.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-web-test\n");
  writeFileSync(
    join(root, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/x",
    }),
  );
  requestTools = [];
  toolResults = [];
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVenice === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVenice;
  rmSync(root, { recursive: true, force: true });
});

const WEB_TOOLS = ["web_search", "web_fetch"];

describe("a bot's web search switch", () => {
  it("with web search off, a chat turn offers no web tool, and a web call is refused", async () => {
    script = { name: "web_search", args: { query: "news" } };
    await runPoolTurn("What is new?", "pool:venice/x", {
      cwd: root,
      chatOnly: true,
      webTools: false,
    });
    expect(requestTools.length).toBeGreaterThan(0);
    for (const names of requestTools) {
      for (const tool of WEB_TOOLS) expect(names).not.toContain(tool);
    }
    expect(toolResults).toEqual(["Web search is off for this bot. Answer without it."]);
  });

  it("with web search off, a repo turn offers no web tool either", async () => {
    script = { name: "web_fetch", args: { url: "https://example.com" } };
    await runPoolTurn("Look it up", "pool:venice/x", { cwd: root, webTools: false });
    expect(requestTools.length).toBeGreaterThan(0);
    for (const names of requestTools) {
      for (const tool of WEB_TOOLS) expect(names).not.toContain(tool);
    }
    expect(toolResults).toEqual(["Web search is off for this bot. Answer without it."]);
  });

  it("with web search on, the request offers web_search and web_fetch", async () => {
    script = { name: "no_such_tool", args: {} };
    await runPoolTurn("What is new?", "pool:venice/x", {
      cwd: root,
      chatOnly: true,
      webTools: true,
    });
    expect(requestTools[0]).toEqual(expect.arrayContaining(WEB_TOOLS));
  });

  it("falls back to Wikipedia when DuckDuckGo returns HTTP 202 bot challenge", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("duckduckgo.com")) {
        return new Response("challenge", { status: 202 });
      }
      if (url.includes("en.wikipedia.org/w/api.php")) {
        return new Response(
          JSON.stringify({
            query: {
              search: [
                {
                  title: "Demographics of Puerto Rico",
                  snippet: "Puerto Rico population 1900 to 2025",
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("", { status: 404 });
    };
    const out = await webSearchDocs("Puerto Rico population", fakeFetch);
    expect(out).toContain("Demographics of Puerto Rico (Wikipedia)");
    expect(out).toContain("https://en.wikipedia.org/wiki/Demographics_of_Puerto_Rico");
  });
});
