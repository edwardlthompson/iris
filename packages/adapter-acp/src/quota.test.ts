import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { AcpClient } from "./client.js";
import { FixtureAgent } from "./fixture.js";
import { AcpRpcError, isQuotaExceeded, routerQuotaView } from "./quota.js";

const plan = {
  pools: [
    {
      poolId: "plan",
      state: "exhausted",
      meters: [
        { meterId: "five_hour", usedPercent: 100, status: "exceeded" },
        { meterId: "seven_day", usedPercent: 64, status: "ok" },
      ],
    },
    {
      poolId: "extra",
      state: "available",
      meters: [{ meterId: "monthly", used: 12.4, limit: 50, status: "ok" }],
    },
  ],
};

function pair(opts?: ConstructorParameters<typeof FixtureAgent>[2]) {
  const c2a = new PassThrough();
  const a2c = new PassThrough();
  return { client: new AcpClient(c2a, a2c), agent: new FixtureAgent(c2a, a2c, opts) };
}

describe("ACP quota view", () => {
  it("maps pools and meters to remaining percent, and blocks an unknown pool state", () => {
    const view = routerQuotaView(plan);
    expect(view.groups.plan).toBe(0);
    expect(view.groups["plan/five_hour"]).toBe(0);
    expect(view.groups["plan/seven_day"]).toBe(0);
    expect(view.groups["extra/monthly"]).toBeCloseTo(75.2);
    expect(view.available).toBe(true);
    expect(routerQuotaView({ pools: [{ poolId: "x", state: "mystery", meters: [] }] })).toEqual({
      groups: { x: 0 },
      available: false,
    });
    expect(routerQuotaView({ pools: [] })).toEqual({ groups: {}, available: true });
  });

  it("treats error -32003 as quota exceeded and ignores other codes", () => {
    expect(isQuotaExceeded(new AcpRpcError(-32003, "5-hour limit reached"))).toBe(true);
    expect(isQuotaExceeded(new AcpRpcError(-32603, "internal"))).toBe(false);
    expect(isQuotaExceeded(new Error("-32003: 5-hour limit reached"))).toBe(false);
  });
});

describe("ACP client quota", () => {
  it("reads quota/status when initialize advertises quota, then keeps a later snapshot", async () => {
    const { client, agent } = pair({ quota: plan, requireApproval: false });
    await client.initialize();
    expect(agent.quotaStatusCalls).toBe(1);
    expect(client.quota.groups["extra/monthly"]).toBeCloseTo(75.2);
    agent.pushQuota({
      pools: [
        {
          poolId: "extra",
          state: "exhausted",
          meters: [{ meterId: "monthly", usedPercent: 100, status: "exceeded" }],
        },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(client.quota.groups.extra).toBe(0);
    expect(client.quota.available).toBe(false);
    client.close();
    agent.close();
  });

  it("does not ask an agent that did not advertise quota", async () => {
    const { client, agent } = pair({ requireApproval: false });
    await client.initialize();
    expect(client.agentSupportsQuota).toBe(false);
    expect(agent.quotaStatusCalls).toBe(0);
    expect(client.quota).toEqual({ groups: {}, available: true });
    client.close();
    agent.close();
  });

  it("reports a prompt refused with -32003 as quota exceeded", async () => {
    const { client, agent } = pair({
      quota: plan,
      promptQuotaExceeded: true,
      requireApproval: false,
    });
    await client.initialize();
    await client.newSession(process.cwd());
    await expect(client.prompt("hello")).rejects.toSatisfy(isQuotaExceeded);
    client.close();
    agent.close();
  });
});
