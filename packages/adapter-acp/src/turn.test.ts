import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { startAcpTurn, type AcpTurnOptions } from "./turn.js";
import type { AcpLaunch } from "./spawn.js";

const here = dirname(fileURLToPath(import.meta.url));
const fakeAgent = join(here, "..", "fixtures", "fake-acp-agent.mjs");

function launch(env: Record<string, string> = {}): AcpLaunch {
  return {
    command: process.execPath,
    args: [fakeAgent],
    cwd: here,
    env: { ...process.env, ...env },
  };
}

function options(over: Partial<AcpTurnOptions> & { prompt: string }): AcpTurnOptions {
  return {
    launch: launch(),
    cwd: here,
    idleTimeoutMs: 5_000,
    cancelGraceMs: 200,
    decide: async () => "allow",
    ...over,
  };
}

describe("startAcpTurn against a real ACP agent process", () => {
  it("runs a plain prompt and returns the reply text and stop reason", async () => {
    const turn = startAcpTurn(options({ prompt: "echo:hello" }));
    const result = await turn.result;
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toContain("echo:hello");
    expect(result.usage).toMatchObject({ inputTokens: 3 });
    expect(result.sessionId).toBe("fake-1");
  });

  it("keeps the sentences either side of a tool call apart in the reply", async () => {
    const result = await startAcpTurn(options({ prompt: "split" })).result;
    expect(result.text).toBe("Running the tests.\n\n0 failures.");
  });

  it("reads the usage an agent reports under _meta when the reply has none (Grok)", async () => {
    const result = await startAcpTurn(options({ prompt: "meta-usage" })).result;
    expect(result.stopReason).toBe("end_turn");
    expect(result.usage).toEqual({
      inputTokens: 7,
      outputTokens: 4,
      totalTokens: 11,
      costUsdTicks: 100000000,
    });
  });

  it("answers a permission with the decision the caller returns", async () => {
    const seen: string[] = [];
    const turn = startAcpTurn(
      options({
        prompt: "perm",
        decide: async (req) => {
          seen.push(`${req.toolCall.title}:${req.toolCall.kind}`);
          return "allow";
        },
      }),
    );
    const result = await turn.result;
    expect(seen).toEqual(["npm test:execute"]);
    expect(result.text).toContain("outcome:allow-once");
    expect(result.permissions).toEqual([{ title: "npm test", kind: "execute", decision: "allow" }]);
  });

  it("rejects a permission when the caller says reject", async () => {
    const turn = startAcpTurn(options({ prompt: "perm", decide: async () => "reject" }));
    const result = await turn.result;
    expect(result.text).toContain("outcome:reject-once");
    expect(result.permissions[0]?.decision).toBe("reject");
  });

  it("rejects a permission when the decision throws, so nothing runs unasked", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "perm",
        decide: async () => {
          throw new Error("phone gone");
        },
      }),
    );
    const result = await turn.result;
    expect(result.text).toContain("outcome:reject-once");
  });

  it("does not time out while a permission is waiting for the phone", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "perm",
        idleTimeoutMs: 100,
        decide: () => new Promise((resolve) => setTimeout(() => resolve("allow"), 400)),
      }),
    );
    const result = await turn.result;
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toContain("outcome:allow-once");
  });

  it("ends a stalled turn as timeout", async () => {
    const turn = startAcpTurn(options({ prompt: "hang", idleTimeoutMs: 120 }));
    const result = await turn.result;
    expect(result.stopReason).toBe("timeout");
  });

  it("cancels a running turn when asked", async () => {
    const turn = startAcpTurn(options({ prompt: "hang", idleTimeoutMs: 60_000 }));
    setTimeout(() => turn.cancel(), 150);
    const result = await turn.result;
    expect(result.stopReason).toBe("cancelled");
  });

  it("does not count the history an agent replays on session/load as this turn's reply", async () => {
    const turn = startAcpTurn(options({ prompt: "echo:again", resumeSessionId: "fake-1" }));
    const result = await turn.result;
    expect(result.resumed).toBe(true);
    expect(result.text).toBe("echo:again");
  });

  it("resumes a session the agent knows with session/load", async () => {
    const turn = startAcpTurn(options({ prompt: "echo:again", resumeSessionId: "fake-1" }));
    const result = await turn.result;
    expect(result.resumed).toBe(true);
    expect(result.sessionId).toBe("fake-1");
  });

  it("forks the session with session/fork when the agent advertises it", async () => {
    const turn = startAcpTurn(options({ prompt: "echo:branch", forkFromSessionId: "fake-1" }));
    const result = await turn.result;
    expect(result.forked).toBe(true);
    expect(result.canFork).toBe(true);
    expect(result.resumed).toBe(false);
    expect(result.sessionId).toBe("fake-1-fork");
    expect(result.text).toBe("echo:branch");
  });

  it("starts a plain new session when the agent does not advertise fork", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:branch",
        forkFromSessionId: "fake-1",
        launch: launch({ FAKE_NO_FORK: "1" }),
      }),
    );
    const result = await turn.result;
    expect(result.forked).toBe(false);
    expect(result.canFork).toBe(false);
    expect(result.sessionId).toBe("fake-1");
  });

  it("starts a plain new session when the agent does not know the session to fork", async () => {
    const turn = startAcpTurn(options({ prompt: "echo:branch", forkFromSessionId: "gone-404" }));
    const result = await turn.result;
    expect(result.forked).toBe(false);
    expect(result.sessionId).toBe("fake-1");
  });

  it("starts a new session when the agent does not know the one asked for", async () => {
    const turn = startAcpTurn(options({ prompt: "echo:new", resumeSessionId: "gone-404" }));
    const result = await turn.result;
    expect(result.resumed).toBe(false);
    expect(result.sessionId).toBe("fake-1");
    expect(result.stopReason).toBe("end_turn");
  });

  it("reports a model the agent refuses, and still runs the turn", async () => {
    const turn = startAcpTurn(options({ prompt: "echo:model", model: "bad-model" }));
    const result = await turn.result;
    expect(result.configErrors[0]).toMatch(/model=bad-model: .*Invalid model value/);
    expect(result.stopReason).toBe("end_turn");
  });

  it("sets extra config options such as reasoning effort, and reports the ones refused", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:effort",
        configOptions: [
          { configId: "thought_level", value: "high" },
          { configId: "reasoning_effort", value: "bad-effort" },
        ],
      }),
    );
    const result = await turn.result;
    expect(result.configErrors).toHaveLength(1);
    expect(result.configErrors[0]).toMatch(/reasoning_effort=bad-effort/);
    expect(result.stopReason).toBe("end_turn");
  });

  it("applies config options chosen from the session the agent offers", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "config",
        configFor: (session) => {
          const models = (session.models as { availableModels: Array<{ modelId: string }> })
            .availableModels;
          const fast = models.find((m) => m.modelId === "fast-model");
          return fast ? [{ configId: "model", value: fast.modelId }] : [];
        },
      }),
    );
    const result = await turn.result;
    expect(result.text).toContain('config:{"model":"fast-model"}');
    expect(result.configErrors).toEqual([]);
  });

  it("answers requests it does not support with method-not-found, so the agent goes on", async () => {
    const turn = startAcpTurn(options({ prompt: "ask" }));
    const result = await turn.result;
    expect(result.text).toContain("asked:-32601");
    expect(result.stopReason).toBe("end_turn");
  });

  it("stops the agent process when the turn ends", async () => {
    const turn = startAcpTurn(options({ prompt: "pid" }));
    const result = await turn.result;
    const pid = Number(/pid:(\d+)/.exec(result.text)?.[1]);
    expect(pid).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 300));
    expect(alive(pid)).toBe(false);
  });

  it("returns an error result instead of throwing when the agent cannot start", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:x",
        launch: { command: "iris-no-such-agent-xyz", args: [], cwd: here },
      }),
    );
    const result = await turn.result;
    expect(result.stopReason.startsWith("error:")).toBe(true);
  });

  it("reports an authentication failure as an error result", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:x",
        authMethodId: "test_login",
        launch: launch({ FAKE_AUTH_FAIL: "1" }),
      }),
    );
    const result = await turn.result;
    expect(result.stopReason).toMatch(/^error:.*not logged in/);
  });

  it("does not send a sign-in to Antigravity 1.5.29, which refuses it over Remote Control", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:x",
        authMethodId: "test_login",
        launch: launch({
          FAKE_AUTH_FAIL: "1",
          FAKE_AGENT_NAME: "antigravity",
          FAKE_AGENT_VERSION: "1.5.29",
        }),
      }),
    );
    const result = await turn.result;
    expect(result.stopReason).not.toMatch(/not logged in/);
  });

  it("still sends the sign-in to Antigravity 1.5.28", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:x",
        authMethodId: "test_login",
        launch: launch({
          FAKE_AUTH_FAIL: "1",
          FAKE_AGENT_NAME: "antigravity",
          FAKE_AGENT_VERSION: "1.5.28",
        }),
      }),
    );
    const result = await turn.result;
    expect(result.stopReason).toMatch(/^error:.*not logged in/);
  });

  it("does not send a plan switch to Antigravity 1.5.29, which refuses it over Remote Control", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:x",
        mode: "plan",
        launch: launch({
          FAKE_REJECT_PLAN: "1",
          FAKE_AGENT_NAME: "antigravity",
          FAKE_AGENT_VERSION: "1.5.29",
        }),
      }),
    );
    const result = await turn.result;
    expect(result.stopReason).not.toMatch(/Plan mode is not available/);
  });

  it("still sends the plan switch to Antigravity 1.5.28", async () => {
    const turn = startAcpTurn(
      options({
        prompt: "echo:x",
        mode: "plan",
        launch: launch({
          FAKE_REJECT_PLAN: "1",
          FAKE_AGENT_NAME: "antigravity",
          FAKE_AGENT_VERSION: "1.5.28",
        }),
      }),
    );
    const result = await turn.result;
    expect(result.stopReason).toMatch(/^error:.*Plan mode is not available/);
  });
});

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
