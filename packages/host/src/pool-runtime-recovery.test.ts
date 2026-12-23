import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/** One scripted model reply: a tool call (its arguments as an object, or as raw text) or a final answer. */
type Reply = {
  content?: string;
  tool?: { name: string; args?: Record<string, unknown>; raw?: string };
};
type Msg = { role: string; content?: unknown };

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
 * Listens on a loopback port that fetch will connect to. On this machine Windows hands out ports from 1024 to 15000, and
 * fetch refuses some of those before it connects ("bad port": 6000, 6566, 6665-6669, 10080 and others). A stub on one of
 * them can never answer, so the port is taken again.
 */
async function listenOnUsablePort(srv: Server): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const port = (srv.address() as { port: number }).port;
    // The stub answers this probe with a 404 and records nothing, so the turn's replies are not affected.
    const refused = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(2_000),
    }).then(
      () => false,
      (err: { cause?: { message?: string } }) => err.cause?.message === "bad port",
    );
    if (!refused) return port;
    await new Promise<void>((r) => srv.close(() => r()));
  }
  throw new Error("no loopback port that fetch accepts after 50 tries");
}

/**
 * One turn against a stub Ollama that answers with `reply(n)`, in a fresh repo holding `files`. Returns what each
 * tool call answered, in order, and the repo folder.
 */
async function turn(
  prompt: string,
  reply: (n: number) => Reply,
  files: Record<string, string> = {},
): Promise<{ results: string[]; repo: string }> {
  const home = mkdtempSync(join(tmpdir(), "iris-rec-home-"));
  const repo = mkdtempSync(join(tmpdir(), "iris-rec-repo-"));
  dirs.push(home, repo);
  process.env.IRIS_HOME = home;
  for (const [name, text] of Object.entries(files)) writeFileSync(join(repo, name), text);
  const bodies: Array<{ messages: Msg[] }> = [];
  let call = 0;
  const srv = createServer((req, res) => {
    res.setHeader("connection", "close");
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url === "/api/chat") {
        bodies.push(JSON.parse(raw) as { messages: Msg[] });
        const r = reply(call);
        call += 1;
        const message = r.tool
          ? {
              tool_calls: [
                {
                  id: `c${call}`,
                  function: {
                    name: r.tool.name,
                    arguments: r.tool.raw ?? JSON.stringify(r.tool.args ?? {}),
                  },
                },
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
      bodies.push(JSON.parse(raw) as { messages: Msg[] });
      const r = reply(call);
      call += 1;
      const message = r.tool
        ? {
            tool_calls: [
              {
                id: `c${call}`,
                type: "function",
                function: {
                  name: r.tool.name,
                  arguments: r.tool.raw ?? JSON.stringify(r.tool.args ?? {}),
                },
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
  const port = await listenOnUsablePort(srv);
  process.env.OLLAMA_HOST = `http://127.0.0.1:${port}`;
  vi.resetModules();
  const { runPoolTurn } = await import("./pool-runtime.js");
  try {
    await runPoolTurn(prompt, "ollama:qwen3.5:27b", { cwd: repo, turbo: true, approval: "turbo" });
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
  const last = bodies.at(-1)?.messages ?? [];
  const results = last.filter((m) => m.role === "tool").map((m) => String(m.content ?? ""));
  return { results, repo };
}

describe("an edit that arrives without its path", () => {
  it("is answered with the fields that did arrive, not a claim that the path left the repo", async () => {
    const out = await turn(
      "Fix a.txt",
      (n) =>
        n === 0
          ? { tool: { name: "edit_file", args: { replacement: "}", target: "" } } }
          : { content: "Could not." },
      { "a.txt": "hello\n" },
    );
    expect(out.results[0]).toContain('edit_file arrived without a "path"');
    expect(out.results[0]).toContain("(fields that arrived: replacement)");
    expect(out.results[0]).not.toContain("must stay inside");
  });

  it("says the arguments were not JSON when nothing could be read from them", async () => {
    const out = await turn(
      "Fix a.txt",
      (n) =>
        n === 0
          ? {
              tool: {
                name: "edit_file",
                raw: '{"path": a.txt", "target": "hello", "replacement": ',
              },
            }
          : { content: "Could not." },
      { "a.txt": "hello\n" },
    );
    expect(out.results[0]).toContain("could not be read as JSON");
    expect(readFileSync(join(out.repo, "a.txt"), "utf8")).toBe("hello\n");
  });

  it("applies to write_file as well, and nothing is written", async () => {
    const out = await turn("Make b.txt", (n) =>
      n === 0
        ? { tool: { name: "write_file", args: { content: "x" } } }
        : { content: "Could not." },
    );
    expect(out.results[0]).toContain('write_file arrived without a "path"');
    expect(out.results[0]).toContain("(fields that arrived: content)");
  });

  it("an edit with its path still works", async () => {
    const out = await turn(
      "Fix a.txt",
      (n) =>
        n === 0
          ? {
              tool: {
                name: "edit_file",
                args: { path: "a.txt", target: "hello", replacement: "bye" },
              },
            }
          : { content: "Done." },
      { "a.txt": "hello\n" },
    );
    expect(out.results[0]).toContain("Edited a.txt (1 replacement).");
    expect(readFileSync(join(out.repo, "a.txt"), "utf8")).toBe("bye\n");
  });
});

describe("reading a file again", () => {
  it("still says it was already read when nothing could have changed it", async () => {
    const out = await turn(
      "Look at out.txt",
      (n) =>
        n < 2 ? { tool: { name: "read_file", args: { path: "out.txt" } } } : { content: "Done." },
      { "out.txt": "first\n" },
    );
    expect(out.results[0]).toContain("first");
    expect(out.results[1]).toContain("Already read above");
  });

  it("reads it afresh once a command has run, because the command may have rewritten it", async () => {
    const out = await turn(
      "Run the build and look at out.txt",
      (n) => {
        if (n === 0) return { tool: { name: "read_file", args: { path: "out.txt" } } };
        if (n === 1) {
          return {
            tool: {
              name: "propose_command",
              args: { command: "node -e \"require('fs').writeFileSync('out.txt','second')\"" },
            },
          };
        }
        if (n === 2) return { tool: { name: "read_file", args: { path: "out.txt" } } };
        return { content: "Done." };
      },
      { "out.txt": "first\n" },
    );
    expect(out.results[0]).toContain("first");
    expect(out.results[2]).toContain("second");
    expect(out.results[2]).not.toContain("Already read above");
  });

  it("reads the new text after the model's own edit, never a stale 'already read' note", async () => {
    const out = await turn(
      "Change hello to bye in a.txt",
      (n) => {
        if (n === 0) return { tool: { name: "read_file", args: { path: "a.txt" } } };
        if (n === 1) {
          return {
            tool: {
              name: "edit_file",
              args: { path: "a.txt", target: "hello", replacement: "bye" },
            },
          };
        }
        if (n === 2) return { tool: { name: "read_file", args: { path: "a.txt" } } };
        return { content: "Done." };
      },
      { "a.txt": "hello\n" },
    );
    expect(out.results[0]).toContain("hello");
    expect(out.results[1]).toContain("Edited a.txt (1 replacement).");
    expect(out.results[2]).toContain("bye");
    expect(out.results[2]).not.toContain("Already read above");
  });

  it("reads the file again for real after an edit fails, because the edit error asks for a re-read", async () => {
    const out = await turn(
      "Change nope to bye in a.txt",
      (n) => {
        if (n === 0) return { tool: { name: "read_file", args: { path: "a.txt" } } };
        if (n === 1) {
          return {
            tool: {
              name: "edit_file",
              args: { path: "a.txt", target: "nope", replacement: "bye" },
            },
          };
        }
        if (n === 2) return { tool: { name: "read_file", args: { path: "a.txt" } } };
        return { content: "Done." };
      },
      { "a.txt": "hello\n" },
    );
    expect(out.results[1]).toContain("Edit failed: target text not found");
    expect(out.results[2]).toContain("hello");
    expect(out.results[2]).not.toContain("Already read above");
  });
});
