import { describe, expect, it } from "vitest";
import type { CliStatusReply, CliToolStatus } from "./cli-setup.js";
import { createCliLegReadiness, resolveCliSpec } from "./cli-leg-registry.js";

function tool(over: Partial<CliToolStatus> & { id: CliToolStatus["id"] }): CliToolStatus {
  return { installed: true, path: `C:/tools/${over.id}.cmd`, version: "1", warning: null, ...over };
}

function reply(tools: CliToolStatus[]): CliStatusReply {
  return { type: "cli_status_result", platform: "win32", checkedAt: 0, catalog: [], tools };
}

describe("command-line leg readiness", () => {
  it("is ready when installed, not shadowed, and signed in", async () => {
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "cursor" })]),
      signedIn: async () => true,
    });
    const state = await ready("cursor");
    expect(state.ready).toBe(true);
    expect(state.tool?.path).toBe("C:/tools/cursor.cmd");
  });

  it("says what is missing when the tool is not installed", async () => {
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "cursor", installed: false, path: null })]),
      signedIn: async () => true,
    });
    expect(await ready("cursor")).toMatchObject({
      ready: false,
      reason: expect.stringMatching(/not installed/),
    });
  });

  it("refuses a command that another program shadows, and shows the warning", async () => {
    const ready = createCliLegReadiness({
      status: async () =>
        reply([
          tool({ id: "cursor", warning: "The agent command runs Grok's program, not Cursor's." }),
        ]),
      signedIn: async () => true,
    });
    expect(await ready("cursor")).toMatchObject({
      ready: false,
      reason: expect.stringMatching(/Grok/),
    });
  });

  it("reports a missing sign-in, and keeps the answer for a minute", async () => {
    let clock = 0;
    let checks = 0;
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "antigravity" })]),
      signedIn: async () => {
        checks += 1;
        return false;
      },
      now: () => clock,
    });
    expect(await ready("antigravity")).toMatchObject({
      ready: false,
      reason: expect.stringMatching(/not signed in/),
    });
    clock = 30_000;
    await ready("antigravity");
    expect(checks).toBe(1);
    clock = 61_000;
    await ready("antigravity");
    expect(checks).toBe(2);
  });
});

describe("a sign-in check that could not finish", () => {
  it("is not reported as a sign-out, and is checked again on the next read", async () => {
    let clock = 0;
    const answers: Array<boolean | null> = [null, true];
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "antigravity" })]),
      signedIn: async () => (answers.length > 0 ? answers.shift() : true) as boolean | null,
      now: () => clock,
    });
    const first = await ready("antigravity");
    expect(first).toMatchObject({ ready: false, authLost: false });
    clock = 1_000;
    expect(await ready("antigravity")).toMatchObject({ ready: true, authLost: false });
  });

  it("keeps a leg ready through one check that could not finish", async () => {
    let clock = 0;
    const answers: Array<boolean | null> = [true, null];
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "antigravity" })]),
      signedIn: async () => (answers.length > 0 ? answers.shift() : true) as boolean | null,
      now: () => clock,
      signedInTtlMs: 1_000,
    });
    expect((await ready("antigravity")).ready).toBe(true);
    clock = 5_000;
    expect(await ready("antigravity")).toMatchObject({ ready: true, authLost: false });
  });

  it("still reports a real sign-out, and keeps it for the cache window", async () => {
    let clock = 0;
    let checks = 0;
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "antigravity" })]),
      signedIn: async () => {
        checks += 1;
        return false;
      },
      now: () => clock,
    });
    expect(await ready("antigravity")).toMatchObject({ ready: false, authLost: true });
    clock = 30_000;
    expect(await ready("antigravity")).toMatchObject({ ready: false, authLost: true });
    expect(checks).toBe(1);
  });
});

describe("usage limits", () => {
  const until = Date.UTC(2026, 10, 29, 18, 30);

  it("is not ready while a plan limit is in force, and says when to try again", async () => {
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "grok" })]),
      signedIn: async () => true,
      limitedUntil: () => ({ kind: "exhausted", until }),
    });
    expect(await ready("grok")).toMatchObject({
      ready: false,
      reason: expect.stringMatching(/Grok Build hit its usage limit\. Iris will try again after /),
    });
  });

  it("describes a rate limit as a short pause", async () => {
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "cursor" })]),
      signedIn: async () => true,
      limitedUntil: () => ({ kind: "rate", until }),
    });
    expect(await ready("cursor")).toMatchObject({
      ready: false,
      reason: expect.stringMatching(/Cursor is rate limited/),
    });
  });

  it("is ready again once the limit has passed", async () => {
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "cursor" })]),
      signedIn: async () => true,
      limitedUntil: () => null,
    });
    expect((await ready("cursor")).ready).toBe(true);
  });
});

describe("resolveCliSpec", () => {
  it("returns the leg's spec pointed at the resolved command", async () => {
    const readiness = createCliLegReadiness({
      status: async () =>
        reply([tool({ id: "cursor", path: "C:/Users/me/cursor-agent/agent.cmd" })]),
      signedIn: async () => true,
    });
    const spec = await resolveCliSpec("cursor", readiness);
    expect(spec?.command).toBe("C:/Users/me/cursor-agent/agent.cmd");
    expect(spec?.args).toEqual(["acp"]);
  });

  it("returns null when the leg is not ready", async () => {
    const readiness = createCliLegReadiness({
      status: async () => reply([tool({ id: "cursor", installed: false, path: null })]),
      signedIn: async () => true,
    });
    expect(await resolveCliSpec("cursor", readiness)).toBeNull();
  });
});
