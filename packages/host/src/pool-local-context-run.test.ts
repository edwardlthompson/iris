import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localContextBudget } from "./pool-local-context.js";

type Reply = { content?: string; tool?: { name: string; args: Record<string, unknown> } };
type Msg = { role: string; content?: unknown; tool_calls?: unknown };
type Body = { messages: Msg[] };

const dirs: string[] = [];
const saved = {
  home: process.env.IRIS_HOME,
  host: process.env.OLLAMA_HOST,
  ctx: process.env.IRIS_OLLAMA_CTX,
};

afterEach(() => {
  for (const [key, value] of [
    ["IRIS_HOME", saved.home],
    ["OLLAMA_HOST", saved.host],
    ["IRIS_OLLAMA_CTX", saved.ctx],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const chars = (m: Msg): number =>
  (typeof m.content === "string" ? m.content.length : JSON.stringify(m.content ?? "").length) +
  (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0);
const total = (b: Body): number => b.messages.reduce((s, m) => s + chars(m), 0);

/**
 * One Ollama turn against a stub that answers with `reply(n)`. The runtime is loaded fresh, so the chat sessions it
 * caches come from the `pool-sessions.json` written here.
 */
async function turn(
  prompt: string,
  reply: (n: number) => Reply,
  setup: {
    sessions?: Record<string, Msg[]>;
    files?: Record<string, string>;
    opts?: Record<string, unknown>;
  } = {},
): Promise<{ text: string; bodies: Body[]; home: string }> {
  const home = mkdtempSync(join(tmpdir(), "iris-lcr-home-"));
  const repo = mkdtempSync(join(tmpdir(), "iris-lcr-repo-"));
  dirs.push(home, repo);
  process.env.IRIS_HOME = home;
  if (setup.sessions)
    writeFileSync(join(home, "pool-sessions.json"), JSON.stringify(setup.sessions));
  for (const [name, text] of Object.entries(setup.files ?? {}))
    writeFileSync(join(repo, name), text);
  const bodies: Body[] = [];
  let call = 0;
  const srv = createServer((req, res) => {
    res.setHeader("connection", "close");
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url === "/api/chat") {
        bodies.push(JSON.parse(raw) as Body);
        const r = reply(call);
        call += 1;
        const message = r.tool
          ? {
              tool_calls: [
                { id: `c${call}`, function: { name: r.tool.name, arguments: r.tool.args } },
              ],
            }
          : { content: r.content ?? "" };
        res.writeHead(200, { "content-type": "application/x-ndjson" });
        res.end(
          `${JSON.stringify({
            model: "qwen3.5:27b",
            message,
            done: true,
            done_reason: r.tool ? "tool_calls" : "stop",
            prompt_eval_count: 100,
            eval_count: 10,
          })}\n`,
        );
        return;
      }
      if (req.url !== "/v1/chat/completions") {
        res.writeHead(404);
        res.end();
        return;
      }
      bodies.push(JSON.parse(raw) as Body);
      const r = reply(call);
      call += 1;
      const message = r.tool
        ? {
            tool_calls: [
              {
                id: `c${call}`,
                type: "function",
                function: { name: r.tool.name, arguments: JSON.stringify(r.tool.args) },
              },
            ],
          }
        : { content: r.content ?? "" };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "qwen3.5:27b",
          choices: [{ message, finish_reason: r.tool ? "tool_calls" : "stop" }],
          usage: { prompt_tokens: 100, completion_tokens: 10 },
        }),
      );
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  process.env.OLLAMA_HOST = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  vi.resetModules();
  const { runPoolTurn } = await import("./pool-runtime.js");
  try {
    const out = await runPoolTurn(prompt, "ollama:qwen3.5:27b", {
      cwd: repo,
      ...(setup.opts ?? {}),
    });
    return { text: out.text, bodies, home };
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
}

const stored = (home: string, key: string): Msg[] =>
  (JSON.parse(readFileSync(join(home, "pool-sessions.json"), "utf8")) as Record<string, Msg[]>)[
    key
  ] ?? [];

describe("what a chat remembers of a turn", () => {
  it("keeps the user's own words, not the lock line and the quoted earlier chat around them", async () => {
    const wrapped =
      "Iris repository lock: edit only C:/x (x on branch main).\n\n" +
      "Earlier Iris chat (oldest first, from every program the user has used here).\n" +
      "User: the earlier question\n\nAssistant (ollama): the earlier answer\n\n" +
      "hello there";
    const out = await turn(wrapped, () => ({ content: "Hi." }), {
      opts: { chatKey: "k1", historyPrompt: "hello there" },
    });
    expect(stored(out.home, "k1")).toEqual([
      { role: "user", content: "hello there" },
      { role: "assistant", content: "Hi." },
    ]);
  });

  it("remembers the whole prompt when no history text is given, as before", async () => {
    const out = await turn("plain prompt", () => ({ content: "Hi." }), { opts: { chatKey: "k2" } });
    expect(stored(out.home, "k2")[0]).toEqual({ role: "user", content: "plain prompt" });
  });

  it("falls back to the whole prompt when the history text is blank, so no empty message is saved", async () => {
    // A message that is only a picture can reach the turn with no text of its own.
    const out = await turn("whole prompt", () => ({ content: "Hi." }), {
      opts: { chatKey: "k4", historyPrompt: "   " },
    });
    expect(stored(out.home, "k4")[0]).toEqual({ role: "user", content: "whole prompt" });
  });
});

describe("a local model's window", () => {
  it("carries only as much earlier chat as the window can spare", async () => {
    const long = (tag: string) =>
      `${tag} ${"lorem ipsum dolor sit amet ".repeat(130)}`.slice(0, 3_500);
    const history: Msg[] = Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: long(i % 2 === 0 ? "question" : "answer"),
    }));
    const out = await turn("hello", () => ({ content: "Hi." }), {
      sessions: { k3: history },
      opts: { chatKey: "k3" },
    });
    const budget = localContextBudget(32_768);
    // The system prompt and the new question come on top of the history, so allow for them.
    expect(total(out.bodies[0]!)).toBeLessThan(budget.historyChars + 8_000);
    // The most recent message survives, the oldest do not.
    const sent = JSON.stringify(out.bodies[0]!.messages);
    expect(sent).toContain("answer");
  });

  it("keeps a long run of big file reads inside the window by cutting down old results", async () => {
    process.env.IRIS_OLLAMA_CTX = "24576";
    const file = Array.from({ length: 2_600 }, (_, i) => `line number ${i} ${"w".repeat(30)}`).join(
      "\n",
    );
    const out = await turn(
      "Look at big.txt",
      (n) =>
        n < 9
          ? {
              tool: {
                name: "read_file",
                args: { path: "big.txt", start: 1 + 250 * n, count: 250 },
              },
            }
          : { content: "Read it all." },
      { files: { "big.txt": file } },
    );
    expect(out.bodies).toHaveLength(10);
    const budget = localContextBudget(24_576);
    // One fresh result of about 12,000 characters may arrive after the cut, so allow for that.
    const biggest = Math.max(...out.bodies.map(total));
    expect(biggest).toBeLessThan(budget.compactChars + 14_000);
    const last = out.bodies.at(-1)!;
    const elided = last.messages.filter(
      (m) => m.role === "tool" && /characters left out/.test(String(m.content)),
    );
    expect(elided.length).toBeGreaterThan(0);
    // Every call still has its answer.
    const calls = last.messages.filter((m) => m.role === "assistant" && m.tool_calls).length;
    expect(last.messages.filter((m) => m.role === "tool")).toHaveLength(calls);
  });

  it("lets the model read a window again once its first result was cut down", async () => {
    process.env.IRIS_OLLAMA_CTX = "24576";
    const file = Array.from({ length: 2_600 }, (_, i) => `line number ${i} ${"w".repeat(30)}`).join(
      "\n",
    );
    const reads = [1, 251, 501, 751, 1001, 1251, 1];
    const out = await turn(
      "Look at big.txt",
      (n) =>
        n < reads.length
          ? { tool: { name: "read_file", args: { path: "big.txt", start: reads[n], count: 250 } } }
          : { content: "Done." },
      { files: { "big.txt": file } },
    );
    const lastTool = out.bodies
      .at(-1)!
      .messages.filter((m) => m.role === "tool")
      .at(-1)!;
    const text = String(lastTool.content);
    expect(text).not.toContain("Already read above");
    expect(text).toContain("showing 1-250");
  });
});
