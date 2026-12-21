import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

type Msg = { role: string; content?: unknown };
type Call = { name: string; args: Record<string, unknown> } | { say: string };

const dirs: string[] = [];
const saved = { home: process.env.IRIS_HOME, host: process.env.OLLAMA_HOST };

afterEach(() => {
  for (const [key, value] of [
    ["IRIS_HOME", saved.home],
    ["OLLAMA_HOST", saved.host],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/**
 * One turn against a stub model. `next(n, toolResults)` says what the model does at step n, given everything the tools
 * answered so far. Returns the tool answers and the stream events the turn sent.
 */
async function turn(
  prompt: string,
  next: (n: number, toolResults: string[]) => Call,
): Promise<{ results: string[]; events: Array<Record<string, unknown>> }> {
  const home = mkdtempSync(join(tmpdir(), "iris-shell-home-"));
  const repo = mkdtempSync(join(tmpdir(), "iris-shell-repo-"));
  dirs.push(home, repo);
  process.env.IRIS_HOME = home;
  const bodies: Array<{ messages: Msg[] }> = [];
  let call = 0;
  const srv = createServer((req, res) => {
    res.setHeader("connection", "close");
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url === "/api/chat") {
        const body = JSON.parse(raw) as { messages: Msg[] };
        bodies.push(body);
        const results = body.messages
          .filter((m) => m.role === "tool")
          .map((m) => String(m.content ?? ""));
        const step = next(call, results);
        call += 1;
        const message =
          "say" in step
            ? { content: step.say }
            : {
                tool_calls: [
                  { id: `c${call}`, function: { name: step.name, arguments: step.args } },
                ],
              };
        res.writeHead(200, { "content-type": "application/x-ndjson" });
        res.end(
          `${JSON.stringify({
            model: "qwen3.5:27b",
            message,
            done: true,
            done_reason: "say" in step ? "stop" : "tool_calls",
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
      const body = JSON.parse(raw) as { messages: Msg[] };
      bodies.push(body);
      const results = body.messages
        .filter((m) => m.role === "tool")
        .map((m) => String(m.content ?? ""));
      const step = next(call, results);
      call += 1;
      const message =
        "say" in step
          ? { content: step.say }
          : {
              tool_calls: [
                {
                  id: `c${call}`,
                  type: "function",
                  function: { name: step.name, arguments: JSON.stringify(step.args) },
                },
              ],
            };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          model: "qwen3.5:27b",
          choices: [{ message, finish_reason: "say" in step ? "stop" : "tool_calls" }],
          usage: { prompt_tokens: 100, completion_tokens: 10 },
        }),
      );
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  process.env.OLLAMA_HOST = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  vi.resetModules();
  const { runPoolTurn } = await import("./pool-runtime.js");
  const events: Array<Record<string, unknown>> = [];
  try {
    await runPoolTurn(prompt, "ollama:qwen3.5:27b", {
      cwd: repo,
      turbo: true,
      approval: "turbo",
      onEvent: (e) => events.push(e),
    });
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
  const last = bodies.at(-1)?.messages ?? [];
  const results = last.filter((m) => m.role === "tool").map((m) => String(m.content ?? ""));
  return { results, events };
}

const PROMPT = "Start the dev server in the background and tell me when it prints ready.";

describe("a shell_session call in a turn", () => {
  it("reaches the stream as a tool event and a result event", async () => {
    const { events } = await turn(PROMPT, (n) =>
      n === 0
        ? { name: "shell_session", args: { action: "start", command: "echo hello_from_session" } }
        : { say: "done" },
    );
    const tool = events.find((e) => e.kind === "tool" && e.name === "shell_session");
    expect(String(tool?.detail)).toBe("start: echo hello_from_session");
    const result = events.find((e) => e.kind === "result" && e.name === "shell_session");
    expect(String(result?.text)).toContain("Started shell session");
  });

  it("tells the model which key carries the session id", async () => {
    const { results } = await turn(PROMPT, (n) =>
      n === 0
        ? { name: "shell_session", args: { action: "start", command: "echo hello_from_session" } }
        : { say: "done" },
    );
    expect(results.join("\n")).toMatch(/Pass sessionId "[0-9a-f]{8}"/);
  });

  it("reads the session when the model spells the key session_id", async () => {
    const { results } = await turn(PROMPT, (n, toolResults) => {
      if (n === 0)
        return {
          name: "shell_session",
          args: { action: "start", command: "echo hello_from_session" },
        };
      if (n === 1) {
        const id = /Started shell session ([0-9a-f]{8})/.exec(toolResults.join("\n"))?.[1] ?? "";
        return { name: "shell_session", args: { action: "read", session_id: id } };
      }
      return { say: "done" };
    });
    const read = results.at(-1) ?? "";
    expect(read).not.toContain("not found");
    expect(read).toMatch(/^\[[0-9a-f]{8} · /);
  });

  it("answers a read with no id by listing the sessions that exist", async () => {
    const { results } = await turn(PROMPT, (n) => {
      if (n === 0)
        return {
          name: "shell_session",
          args: { action: "start", command: "echo hello_from_session" },
        };
      if (n === 1) return { name: "shell_session", args: { action: "read" } };
      return { say: "done" };
    });
    const read = results.at(-1) ?? "";
    expect(read).toContain("No sessionId given");
    expect(read).toMatch(/Active sessions:\n[0-9a-f]{8} /);
  });
});
