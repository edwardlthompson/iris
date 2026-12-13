import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovalLevel } from "./approval-ladder.js";
import type { BotToolContext } from "./bot-peer-tools.js";
import { newBotCallBudget } from "./bot-peers.js";
import { runPoolTurn } from "./pool-runtime.js";
import { newTurnClock } from "./turn-clock.js";

/**
 * A stub LiteLLM proxy on a local port. The first completion asks for the tool set in `script`; the
 * next one answers "done". Each tool result it is sent is kept, so a test can see whether a step ran.
 */
let server: Server;
let port = 0;
let script: { name: string; args: Record<string, string> } = { name: "list_files", args: {} };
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

let root = "";
let savedHome: string | undefined;
let savedKey: string | undefined;
let savedVenice: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-pool-approval-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = root;
  delete process.env.LITELLM_MASTER_KEY;
  // A real Venice key in the shell would make these turns ask the live Venice balance.
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-approval-test\n");
  writeFileSync(
    join(root, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/x",
    }),
  );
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

/** Runs one turn in which the model asks for `tool`, with `approve` answering every question. */
async function runAsk(
  level: ApprovalLevel,
  tool: { name: string; args: Record<string, string> },
  approve: (summary: string) => Promise<boolean>,
) {
  script = tool;
  const onApproval = vi.fn(approve);
  await runPoolTurn("do the thing", "pool:venice/x", {
    cwd: root,
    turbo: level === "turbo",
    approval: level,
    onApproval,
  });
  return onApproval;
}

describe("tool approval inside a bot turn", () => {
  it("at Ask, a command waits for the phone, and a Deny refuses it", async () => {
    const onApproval = await runAsk(
      "ask",
      { name: "propose_command", args: { command: "curl https://example.com" } },
      async () => false,
    );
    expect(onApproval).toHaveBeenCalledTimes(1);
    expect(String(onApproval.mock.calls[0]?.[0])).toContain("curl https://example.com");
    expect(toolResults).toEqual(["Denied"]);
  });

  it("at Ask, an edit waits for the phone, and an Allow lets it run", async () => {
    const onApproval = await runAsk(
      "ask",
      { name: "edit_file", args: { path: "missing.txt", target: "a", replacement: "b" } },
      async () => true,
    );
    expect(onApproval).toHaveBeenCalledTimes(1);
    expect(toolResults).toHaveLength(1);
    expect(toolResults[0]).not.toBe("Denied");
  });

  it("at Auto, an edit runs without asking", async () => {
    const onApproval = await runAsk(
      "auto",
      { name: "edit_file", args: { path: "missing.txt", target: "a", replacement: "b" } },
      async () => false,
    );
    expect(onApproval).not.toHaveBeenCalled();
  });

  it("at Ask, a read does not ask", async () => {
    const onApproval = await runAsk(
      "ask",
      { name: "list_files", args: { path: "." } },
      async () => false,
    );
    expect(onApproval).not.toHaveBeenCalled();
  });

  it("at Ask, an MCP call waits for the phone, and a Deny refuses it", async () => {
    const onApproval = await runAsk(
      "ask",
      { name: "mcp_call", args: { server: "docs", tool: "search" } },
      async () => false,
    );
    expect(onApproval).toHaveBeenCalledTimes(1);
    expect(String(onApproval.mock.calls[0]?.[0])).toContain("docs");
    expect(toolResults).toEqual(["Denied"]);
  });

  it("at Auto, an MCP call still waits for the phone", async () => {
    const onApproval = await runAsk(
      "auto",
      { name: "mcp_call", args: { server: "docs", tool: "search" } },
      async () => false,
    );
    expect(onApproval).toHaveBeenCalledTimes(1);
    expect(toolResults).toEqual(["Denied"]);
  });

  it("at Turbo, nothing asks", async () => {
    const onApproval = await runAsk(
      "turbo",
      { name: "list_files", args: { path: "." } },
      async () => false,
    );
    expect(onApproval).not.toHaveBeenCalled();
  });
});

describe("a bot's ask and document steps name their content to the phone", () => {
  it("an ask_bot step names the bot and the question", async () => {
    script = { name: "ask_bot", args: { bot: "Expert", message: "What is 2+2?" } };
    const onApproval = vi.fn<(summary: string) => Promise<boolean>>(async () => false);
    await runPoolTurn("do the thing", "pool:venice/x", { cwd: root, approval: "ask", onApproval });
    expect(onApproval.mock.calls[0]?.[0]).toBe("Ask Expert: What is 2+2?");
    expect(toolResults).toEqual(["Denied"]);
  });

  it("a create_document step names the file and its kind", async () => {
    script = { name: "create_document", args: { kind: "xlsx", title: "Sales" } };
    const onApproval = vi.fn<(summary: string) => Promise<boolean>>(async () => false);
    await runPoolTurn("do the thing", "pool:venice/x", { cwd: root, approval: "ask", onApproval });
    expect(onApproval.mock.calls[0]?.[0]).toBe("Make a file: Sales (xlsx)");
  });
});

describe("the owner's approval shows the whole question, and a late approval does not end the turn", () => {
  it("passes the full question as the step's detail, past the summary's length", async () => {
    const question = `Compare ${"the two options carefully ".repeat(8)}and say which is safer.`;
    script = { name: "ask_bot", args: { bot: "Expert", message: question } };
    const onApproval = vi.fn<(summary: string, detail?: string) => Promise<boolean>>(
      async () => false,
    );
    await runPoolTurn("do the thing", "pool:venice/x", { cwd: root, approval: "ask", onApproval });
    expect(onApproval.mock.calls[0]?.[0].length).toBeLessThanOrEqual(200);
    expect(onApproval.mock.calls[0]?.[1]).toBe(question);
  });

  it("a step the owner allows after the turn's limit still lets the turn finish", async () => {
    script = { name: "ask_bot", args: { bot: "Expert", message: "What is 2+2?" } };
    const botTools: BotToolContext = {
      ownerId: "asker",
      listBots: () => [],
      chain: ["asker"],
      budget: newBotCallBudget(),
      documents: [],
      ask: async () => ({ text: "4", ok: true, attachments: [] }),
    };
    // The turn's clock is driven here, so only the owner's wait moves it: the answer takes 5 s on the clock, and
    // the limit is 1 s of working time. The wait must not count, so the turn still finishes.
    let clockMs = 0;
    const clock = newTurnClock(() => clockMs);
    const onApproval = vi.fn(async () => {
      clockMs += 5_000;
      return true;
    });
    const out = await runPoolTurn("do the thing", "pool:venice/x", {
      cwd: root,
      approval: "ask",
      onApproval,
      botTools,
      turnLimit: { clock, limitMs: 1000 },
    });
    expect(out.stopReason).toBe("end_turn");
    expect(out.text).toBe("done");
  });
});
