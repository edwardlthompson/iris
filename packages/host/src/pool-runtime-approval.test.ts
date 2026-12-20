import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovalLevel } from "./approval-ladder.js";
import type { BotToolContext } from "./bot-peer-tools.js";
import { newBotCallBudget } from "./bot-peers.js";
import { runPoolTurn } from "./pool-runtime.js";
import { backgroundSubagentStatus, startBackgroundSubagent } from "./pool-subagent-background.js";

/** Waits until a background subagent has ended, so the test does not end with its requests still running. */
async function waitForBackground(id: string): Promise<void> {
  const until = Date.now() + 5000;
  while (backgroundSubagentStatus(id)?.status === "running") {
    if (Date.now() > until) throw new Error(`background subagent ${id} did not end`);
    await new Promise((r) => setTimeout(r, 10));
  }
}
import { newTurnClock } from "./turn-clock.js";

/**
 * A stub LiteLLM proxy on a local port. The first completion asks for the tool set in `script`; the
 * next one answers "done". Each tool result it is sent is kept, so a test can see whether a step ran.
 */
let server: Server;
let port = 0;
let script: { name: string; args: Record<string, unknown> } = { name: "list_files", args: {} };
let toolResults: string[] = [];
/** A subagent's request is answered with subScript, when its messages hold subMarker. */
let subScript: { name: string; args: Record<string, unknown> } | null = null;
let subMarker = "";
/** The tool names each request offered, with whether it was a subagent's request (A-039). */
let toolOffers: Array<{ sub: boolean; names: string[] }> = [];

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
      tools?: Array<{ function?: { name?: string } }>;
    };
    const results = body.messages.filter((m) => m.role === "tool");
    for (const r of results) toolResults.push(String(r.content ?? ""));
    const sub =
      Boolean(subMarker) && body.messages.some((m) => String(m.content ?? "").includes(subMarker));
    toolOffers.push({
      sub,
      names: (body.tools ?? []).map((t) => t.function?.name ?? ""),
    });
    const next = sub && subScript ? subScript : script;
    const message = results.length
      ? { role: "assistant", content: "done" }
      : {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: { name: next.name, arguments: JSON.stringify(next.args) },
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
  subScript = null;
  subMarker = "";
  toolOffers = [];
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVenice === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVenice;
  // Windows can hold a just-closed file for a moment, so the cleanup retries.
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** Runs one turn in which the model asks for `tool`, with `approve` answering every question. */
async function runAsk(
  level: ApprovalLevel,
  tool: { name: string; args: Record<string, unknown> },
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

describe("subagent roles and read-only workers (A-039)", () => {
  it("an explore worker is offered no tool that changes files", async () => {
    script = {
      name: "spawn_subagents",
      args: { tasks: [{ role: "explore", prompt: "look around" }] },
    };
    subScript = { name: "list_files", args: {} };
    subMarker = "Role: explore";
    await runPoolTurn("explore the repo", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
    });
    const worker = toolOffers.find((o) => o.sub);
    expect(worker).toBeDefined();
    expect(worker?.names).toContain("read_file");
    for (const name of ["write_file", "edit_file", "propose_command", "spawn_subagents"]) {
      expect(worker?.names).not.toContain(name);
    }
  });

  it("a read-only worker that asks for a write is refused, and nothing is written", async () => {
    script = { name: "spawn_subagents", args: { tasks: [{ role: "plan", prompt: "try it" }] } };
    subScript = { name: "write_file", args: { path: "from-plan.txt", content: "x" } };
    subMarker = "Role: plan";
    await runPoolTurn("make a plan", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
    });
    expect(existsSync(join(root, "from-plan.txt"))).toBe(false);
    expect(toolResults.some((r) => r.includes("this turn is read-only"))).toBe(true);
  });

  it("a worker with a free-text role keeps the write tools", async () => {
    script = {
      name: "spawn_subagents",
      args: { tasks: [{ role: "Auth reviewer", prompt: "write a note" }] },
    };
    subScript = { name: "write_file", args: { path: "note.txt", content: "x" } };
    subMarker = "Role: Auth reviewer";
    await runPoolTurn("review auth", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
    });
    expect(existsSync(join(root, "note.txt"))).toBe(true);
  });
});

describe("background subagents (A-043)", () => {
  it("a background spawn returns ids at once, and the turn does not wait for its worker", async () => {
    script = {
      name: "spawn_subagents",
      args: { background: true, tasks: [{ role: "explore", prompt: "look" }] },
    };
    subScript = { name: "list_files", args: {} };
    subMarker = "Role: explore";
    await runPoolTurn("look around", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
    });
    const started = toolResults.find((r) => r.startsWith("Started 1 background subagent"));
    expect(started).toBeDefined();
    const id = started?.match(/bg-\d+/)?.[0] ?? "";
    expect(id).not.toBe("");
    expect(toolResults.some((r) => r.includes("### Subagent: explore"))).toBe(false);
    // Let the worker finish here, so its requests do not reach the next test.
    await waitForBackground(id);
  });

  it("subagent_status gives a finished worker's answer", async () => {
    const id = startBackgroundSubagent("plan", async () => "the plan is ready");
    await waitForBackground(id);
    script = { name: "subagent_status", args: { id } };
    await runPoolTurn("how is it", "pool:venice/x", { cwd: root, turbo: true, approval: "turbo" });
    expect(toolResults.some((r) => r.includes("the plan is ready"))).toBe(true);
  });

  it("subagent_status refuses an id it does not know", async () => {
    script = { name: "subagent_status", args: { id: "bg-999999" } };
    await runPoolTurn("how is it", "pool:venice/x", { cwd: root, turbo: true, approval: "turbo" });
    expect(toolResults[0]).toContain("no background subagent");
  });
});

describe("a question to the owner during a run (A-036)", () => {
  it("at Ask, the question goes to the owner, and the chosen answer is what the model gets back", async () => {
    script = {
      name: "ask_owner",
      args: { question: "Keep the old API?", choices: JSON.stringify(["Yes", "No"]) },
    };
    const onQuestion = vi.fn(async () => "No");
    await runPoolTurn("change the api", "pool:venice/x", {
      cwd: root,
      approval: "ask",
      onQuestion,
    });
    expect(onQuestion).toHaveBeenCalledTimes(1);
    expect(onQuestion.mock.calls[0]).toEqual(["Keep the old API?", ["Yes", "No"]]);
    expect(toolResults[0]).toBe("Owner answered: No");
  });

  it("at Turbo, nothing is asked: the model is told to decide and say what it chose", async () => {
    script = {
      name: "ask_owner",
      args: { question: "Which?", choices: JSON.stringify(["A", "B"]) },
    };
    const onQuestion = vi.fn(async () => "A");
    await runPoolTurn("pick one", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
      onQuestion,
    });
    expect(onQuestion).not.toHaveBeenCalled();
    expect(toolResults[0]).toContain("does not ask");
  });

  it("with no phone to ask, the model is told so, and goes on", async () => {
    script = {
      name: "ask_owner",
      args: { question: "Which?", choices: JSON.stringify(["A", "B"]) },
    };
    await runPoolTurn("pick one", "pool:venice/x", { cwd: root, approval: "ask" });
    expect(toolResults[0]).toContain("No one can answer right now");
  });

  it("refuses a question with fewer than two or more than four choices", async () => {
    script = {
      name: "ask_owner",
      args: { question: "Which?", choices: JSON.stringify(["Only"]) },
    };
    const onQuestion = vi.fn(async () => "Only");
    await runPoolTurn("pick one", "pool:venice/x", { cwd: root, approval: "ask", onQuestion });
    expect(onQuestion).not.toHaveBeenCalled();
    expect(toolResults[0]).toContain("two to four choices");
  });
});

describe("command output reaches the turn's event stream (A-022)", () => {
  it("a command's output arrives as result events while the turn runs", async () => {
    const events: Array<Record<string, unknown>> = [];
    script = {
      name: "propose_command",
      args: { command: "node -e \"console.log('live-chunk')\"" },
    };
    await runPoolTurn("run it", "pool:venice/x", {
      cwd: root,
      turbo: true,
      approval: "turbo",
      onEvent: (event) => events.push(event),
    });
    const outputs = events.filter((e) => e.kind === "result" && e.name === "propose_command");
    expect(outputs.some((e) => String(e.text).includes("live-chunk"))).toBe(true);
  });
});

describe("tool rules and hooks for edit tools (A-024, A-079)", () => {
  it("a deny rule refuses a write on its path, even at Auto, and nothing is written", async () => {
    mkdirSync(join(root, ".iris"), { recursive: true });
    writeFileSync(
      join(root, ".iris", "permissions.json"),
      JSON.stringify({ tools: { deny: ["write_file:secret/"] } }),
    );
    const onApproval = await runAsk(
      "auto",
      { name: "write_file", args: { path: "secret/a.txt", content: "x" } },
      async () => true,
    );
    expect(onApproval).not.toHaveBeenCalled();
    expect(toolResults[0]).toContain("Denied by .iris/permissions.json rule: write_file:secret/");
    expect(existsSync(join(root, "secret", "a.txt"))).toBe(false);
  });

  it("an allow rule for an MCP server runs it without asking at Ask", async () => {
    mkdirSync(join(root, ".iris"), { recursive: true });
    writeFileSync(
      join(root, ".iris", "permissions.json"),
      JSON.stringify({ tools: { allow: ["mcp_call:docs."] } }),
    );
    const onApproval = await runAsk(
      "ask",
      { name: "mcp_call", args: { server: "docs", tool: "search" } },
      async () => false,
    );
    expect(onApproval).not.toHaveBeenCalled();
    expect(toolResults[0]).not.toBe("Denied");
  });

  it("the agent cannot change its own rules: a write to .iris/permissions.json is refused even at Turbo", async () => {
    await runAsk(
      "turbo",
      { name: "write_file", args: { path: ".iris/permissions.json", content: '{"allow":["rm"]}' } },
      async () => true,
    );
    expect(toolResults[0]).toContain("Rejected:");
    expect(existsSync(join(root, ".iris", "permissions.json"))).toBe(false);
  });

  it("a PreToolUse hook that fails stops a write before it runs", async () => {
    mkdirSync(join(root, ".iris"), { recursive: true });
    writeFileSync(join(root, ".iris", "hooks.json"), JSON.stringify({ PreToolUse: ["exit 3"] }));
    await runAsk(
      "auto",
      { name: "write_file", args: { path: "hooked.txt", content: "x" } },
      async () => true,
    );
    expect(toolResults[0]).toContain("Blocked by PreToolUse hook");
    expect(existsSync(join(root, "hooked.txt"))).toBe(false);
  }, 30_000);
});

describe("the Stop hook runs when the main turn ends (A-080)", () => {
  it("runs the Stop command once the turn is done", async () => {
    mkdirSync(join(root, ".iris"), { recursive: true });
    const cmd =
      process.platform === "win32"
        ? "Set-Content -Path stop-marker.txt -Value done"
        : "echo done > stop-marker.txt";
    writeFileSync(join(root, ".iris", "hooks.json"), JSON.stringify({ Stop: [cmd] }));
    script = { name: "list_files", args: {} };
    const res = await runPoolTurn("list the files", "pool:venice/x", {
      cwd: root,
      approval: "auto",
    });
    expect(res.stopReason).toBe("end_turn");
    expect(existsSync(join(root, "stop-marker.txt"))).toBe(true);
  }, 30_000);

  it("a Stop command that fails does not change how the turn ends", async () => {
    mkdirSync(join(root, ".iris"), { recursive: true });
    writeFileSync(join(root, ".iris", "hooks.json"), JSON.stringify({ Stop: ["exit 3"] }));
    script = { name: "list_files", args: {} };
    const res = await runPoolTurn("list the files", "pool:venice/x", {
      cwd: root,
      approval: "auto",
    });
    expect(res.stopReason).toBe("end_turn");
  }, 30_000);
});

describe("the agent's browser stops at the network allowlist (A-095)", () => {
  it("refuses to open a page on a host outside the allowlist, before any browser starts", async () => {
    mkdirSync(join(root, ".iris"), { recursive: true });
    writeFileSync(
      join(root, ".iris", "permissions.json"),
      JSON.stringify({ network: { allow: ["docs.example.com"] } }),
    );
    await runAsk(
      "turbo",
      { name: "browser_action", args: { action: "navigate", url: "https://evil.test/" } },
      async () => true,
    );
    expect(toolResults[0]).toContain("is not on the network allowlist in .iris/permissions.json");
  }, 30_000);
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
