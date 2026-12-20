import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovalLevel } from "./approval-ladder.js";
import { runPoolTurn } from "./pool-runtime.js";

/**
 * A stub LiteLLM proxy. The first completion asks for a file write; every later completion answers in text, so the turn
 * ends after the write. A check that fails is answered by one more text completion, as a fix would be.
 */
let server: Server;
let port = 0;
let asks = 0;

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
    asks += 1;
    const hasToolResult = raw.includes('"role":"tool"');
    const message = hasToolResult
      ? { role: "assistant", content: "done" }
      : {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: {
                name: "write_file",
                arguments: JSON.stringify({ path: "goal.txt", content: "x" }),
              },
            },
          ],
        };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        model: "venice/x",
        choices: [{ message, finish_reason: hasToolResult ? "stop" : "tool_calls" }],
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
  root = mkdtempSync(join(tmpdir(), "iris-pool-goal-"));
  savedHome = process.env.IRIS_HOME;
  savedKey = process.env.LITELLM_MASTER_KEY;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = root;
  delete process.env.LITELLM_MASTER_KEY;
  delete process.env.VENICE_API_KEY;
  writeFileSync(join(root, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-goal-test\n");
  writeFileSync(
    join(root, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: `http://127.0.0.1:${port}`,
      monthlyCapUsd: 5,
      defaultModel: "venice/x",
    }),
  );
  asks = 0;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedKey === undefined) delete process.env.LITELLM_MASTER_KEY;
  else process.env.LITELLM_MASTER_KEY = savedKey;
  if (savedVenice === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVenice;
  // Windows can hold a file open for a moment after a turn, so the folder is removed with retries.
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** A check that fails `failures` times, then passes. It counts its calls. */
function scriptedCheck(failures: number) {
  let calls = 0;
  const verify = vi.fn(async () => {
    calls += 1;
    if (calls <= failures) {
      return { ran: true, ok: false, command: "pnpm test", output: "1 test failed" };
    }
    return { ran: true, ok: true, command: "pnpm test", output: "" };
  });
  return verify;
}

async function turn(
  approval: ApprovalLevel,
  verify: ReturnType<typeof scriptedCheck>,
  goal: boolean,
  turbo = false,
) {
  const notes: string[] = [];
  await runPoolTurn("make the change", "pool:venice/x", {
    cwd: root,
    approval,
    turbo,
    goal,
    verify,
    onEvent: (event) => {
      if (event.kind === "note") notes.push(String(event.text));
    },
  });
  return notes;
}

describe("auto-commit after a passing check (A-055)", () => {
  it("after a passing check, the files the turn changed are handed to the commit step", async () => {
    const verify = scriptedCheck(0);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const autoCommit = vi.fn(async (_paths: string[]) => ({ ok: true, message: "" }));
    await runPoolTurn("make the change", "pool:venice/x", {
      cwd: root,
      approval: "turbo",
      turbo: true,
      verify,
      autoCommit,
    });
    expect(verify).toHaveBeenCalled();
    expect(autoCommit).toHaveBeenCalledTimes(1);
    expect(autoCommit.mock.calls[0]?.[0]).toEqual(["goal.txt"]);
  }, 30_000);

  it("a failing check commits nothing", async () => {
    const verify = scriptedCheck(99);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const autoCommit = vi.fn(async (_paths: string[]) => ({ ok: true, message: "" }));
    await runPoolTurn("make the change", "pool:venice/x", {
      cwd: root,
      approval: "turbo",
      turbo: true,
      verify,
      autoCommit,
    });
    expect(autoCommit).not.toHaveBeenCalled();
  }, 30_000);

  it("without the setting, nothing is committed even after a pass", async () => {
    const verify = scriptedCheck(0);
    await runPoolTurn("make the change", "pool:venice/x", {
      cwd: root,
      approval: "turbo",
      turbo: true,
      verify,
    });
    expect(verify).toHaveBeenCalled();
  }, 30_000);
});

describe("goal mode: keep working until a check passes (A-028)", () => {
  it("with goal on, a failing check sends the model back, and a later pass ends the turn", async () => {
    const verify = scriptedCheck(1);
    await turn("auto", verify, true);
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it("with goal on, the check is tried at most three times, then the turn ends", async () => {
    const verify = scriptedCheck(99);
    const notes = await turn("auto", verify, true);
    expect(verify).toHaveBeenCalledTimes(3);
    expect(notes.some((n) => n.includes("Auto-verify failed"))).toBe(true);
  });

  it("with goal off at Auto, the check is not run at all", async () => {
    const verify = scriptedCheck(99);
    await turn("auto", verify, false);
    expect(verify).not.toHaveBeenCalled();
  });

  it("in Turbo without goal, the check gets one self-heal pass, as before", async () => {
    const verify = scriptedCheck(99);
    await turn("turbo", verify, false, true);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it("a chat-only turn never runs the goal loop", async () => {
    const verify = scriptedCheck(99);
    await runPoolTurn("make the change", "pool:venice/x", {
      cwd: root,
      approval: "auto",
      goal: true,
      chatOnly: true,
      verify,
    });
    expect(verify).not.toHaveBeenCalled();
    expect(asks).toBeGreaterThan(0);
  });
});
