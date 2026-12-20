import { join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { AcpClient } from "./client.js";
import { FixtureAgent } from "./fixture.js";
import { ACP_CAPABILITIES } from "./capabilities.js";

function pair(
  opts?: ConstructorParameters<typeof FixtureAgent>[2],
  timeoutsMs?: Record<string, number>,
): {
  client: AcpClient;
  agent: FixtureAgent;
} {
  // client→agent
  const c2a = new PassThrough();
  // agent→client
  const a2c = new PassThrough();
  const agent = new FixtureAgent(c2a, a2c, opts);
  const client = new AcpClient(c2a, a2c, timeoutsMs);
  return { client, agent };
}

describe("@iris/adapter-acp capabilities", () => {
  it("advertises baseUrlOverride for pool mode", () => {
    expect(ACP_CAPABILITIES.baseUrlOverride).toBe(true);
    expect(ACP_CAPABILITIES.streaming).toBe(true);
    expect(ACP_CAPABILITIES.toolApproval).toBe(true);
  });
});

describe("@iris/adapter-acp session", () => {
  it("streams, requests approval, and completes", async () => {
    const { client, agent } = pair({ requireApproval: true, streamDelayMs: 1 });
    const updates: unknown[] = [];
    const permissions: unknown[] = [];

    client.on("update", (u) => updates.push(u));
    client.on("permission", (p) => {
      permissions.push(p);
      client.answerPermission(p, "allow");
    });

    const init = await client.initialize();
    expect(init.agentInfo?.name).toBe("iris-fixture-agent");
    expect(init.agentCapabilities?.baseUrlOverride).toBe(true);

    const sessionId = await client.newSession(process.cwd());
    expect(sessionId).toMatch(/^sess_/);

    const result = await client.prompt("hello");
    expect(result.stopReason).toBe("end_turn");
    expect(updates.length).toBeGreaterThanOrEqual(2);
    expect(permissions).toHaveLength(1);
    expect(agent.lastPermissionOutcome).toEqual({
      outcome: { outcome: "selected", optionId: "allow-once" },
    });

    client.close();
    agent.close();
  });

  it("cancels cleanly mid-turn", async () => {
    const { client, agent } = pair({
      requireApproval: true,
      elicit: true,
      streamDelayMs: 30,
    });

    client.on("elicitation", (e) => {
      client.cancel();
      client.answerElicitation(e.id, "no");
    });
    client.on("permission", (p) => client.answerPermission(p, "allow"));

    await client.initialize();
    await client.newSession(process.cwd());
    const result = await client.prompt("slow");
    expect(result.stopReason).toBe("cancelled");

    client.close();
    agent.close();
  });

  it("answers a permission with the option whose kind matches the decision", async () => {
    const { client, agent } = pair({ requireApproval: true, streamDelayMs: 1 });
    client.on("permission", (p) => client.answerPermission(p, "reject"));

    await client.initialize();
    await client.newSession(process.cwd());
    await client.prompt("run it");

    expect(agent.lastPermissionOutcome).toEqual({
      outcome: { outcome: "selected", optionId: "reject-once" },
    });
    client.close();
    agent.close();
  });

  it("loads a session the agent knows, then sets the mode and the model", async () => {
    const { client, agent } = pair({ streamDelayMs: 1 });
    await client.initialize();
    const sessionId = await client.newSession(process.cwd());

    await client.loadSession(sessionId, process.cwd());
    expect(client.activeSessionId).toBe(sessionId);
    await client.setMode("ask");
    await client.setConfig("model", "fixture-model");
    expect(agent.lastConfig).toEqual({ configId: "model", value: "fixture-model" });
    expect(agent.lastMode).toBe("ask");

    client.close();
    agent.close();
  });

  it("sends the current workspace as cwd when it loads a session (Antigravity 1.6.1)", async () => {
    const { client, agent } = pair({ streamDelayMs: 1 });
    await client.initialize();
    const sessionId = await client.newSession(process.cwd());
    const moved = join(process.cwd(), "moved-workspace");
    await client.loadSession(sessionId, moved);
    expect(agent.lastLoadCwd).toBe(moved);
    client.close();
    agent.close();
  });

  it("rejects a load for a session the agent does not know", async () => {
    const { client, agent } = pair({ streamDelayMs: 1 });
    await client.initialize();
    await expect(client.loadSession("sess_missing", process.cwd())).rejects.toThrow(
      /unknown session/,
    );
    client.close();
    agent.close();
  });

  it("forks a session the agent knows into a new session id", async () => {
    const { client, agent } = pair({ streamDelayMs: 1 });
    await client.initialize();
    expect(client.agentSupportsFork).toBe(true);
    const original = await client.newSession(process.cwd());

    const forked = await client.forkSession(original, process.cwd());
    expect(forked).toMatch(/^sess_/);
    expect(forked).not.toBe(original);
    expect(client.activeSessionId).toBe(forked);
    expect(agent.lastForkedFrom).toBe(original);

    client.close();
    agent.close();
  });

  it("branches after a chosen step when a messageId is given", async () => {
    const { client, agent } = pair({ streamDelayMs: 1 });
    await client.initialize();
    const original = await client.newSession(process.cwd());

    await client.forkSession(original, process.cwd(), "msg_step_7");
    expect(agent.lastForkedFrom).toBe(original);
    expect(agent.lastForkMessageId).toBe("msg_step_7");

    await client.forkSession(original, process.cwd());
    expect(agent.lastForkMessageId).toBeNull();

    client.close();
    agent.close();
  });

  it("does not report fork support when the agent does not advertise it", async () => {
    const { client, agent } = pair({ streamDelayMs: 1, fork: false });
    await client.initialize();
    expect(client.agentSupportsFork).toBe(false);
    client.close();
    agent.close();
  });

  it("rejects a fork of a session the agent does not know", async () => {
    const { client, agent } = pair({ streamDelayMs: 1 });
    await client.initialize();
    await expect(client.forkSession("sess_missing", process.cwd())).rejects.toThrow(
      /unknown session/,
    );
    client.close();
    agent.close();
  });

  it("times out a request that gets no reply", async () => {
    const c2a = new PassThrough();
    const a2c = new PassThrough();
    const client = new AcpClient(c2a, a2c, { initialize: 20 });
    await expect(client.initialize()).rejects.toThrow(/initialize timed out after 20 ms/);
    client.close();
  });

  it("rejects pending requests when stdin fails instead of crashing", async () => {
    const c2a = new PassThrough();
    const a2c = new PassThrough();
    const client = new AcpClient(c2a, a2c);
    const pending = client.initialize();
    c2a.destroy(new Error("EPIPE"));
    await expect(pending).rejects.toThrow(/EPIPE/);
    client.close();
  });
});
