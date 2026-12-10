import { describe, expect, it } from "vitest";
import { refusedBeforeRun } from "./leg-failover.js";
import { quotaGroupIds } from "./quota-hold.js";
import { createCliLegReadiness } from "./cli-leg-registry.js";
import type { LadderModel, Quota } from "./model-ladder.js";

describe("Auto mode failover & leg auth watchdog", () => {
  it("treats Claude auth/login failures before any tool ran as refusedBeforeRun", () => {
    expect(refusedBeforeRun(new Error("Claude Code is not logged in. Please run /login"))).toBe(
      true,
    );
    expect(refusedBeforeRun(new Error("401 authentication_error"))).toBe(true);
    expect(refusedBeforeRun(new Error("spawn claude ENOENT"))).toBe(true);
  });

  it("holds all pool models together when Venice/pool runs out of credits", () => {
    const pick = {
      id: "pool:venice/deepseek-v4.1-flash",
      leg: "pool",
      level: "savings",
      label: "Venice · DeepSeek",
      quota: "pool",
      remainingPct: 100,
    } as LadderModel;
    const quota: Quota = {
      cursorLeft: 100,
      groups: {},
      claudeOn: false,
      antiOn: true,
      grokOn: false,
      poolOn: true,
      poolModels: ["venice/deepseek-v4.1-flash", "venice/qwen-3.6-plus"],
    };
    const held = quotaGroupIds(pick, quota);
    expect(held).toContain("pool:venice/deepseek-v4.1-flash");
    expect(held).toContain("pool:venice/qwen-3.6-plus");
  });

  it("marks an installed CLI leg with authLost: true when sign-in is lost", async () => {
    const ready = createCliLegReadiness({
      status: async () => ({
        type: "cli_status_result",
        platform: "win32",
        checkedAt: 0,
        catalog: [],
        tools: [
          {
            id: "antigravity",
            name: "Antigravity CLI",
            command: "agy",
            installed: true,
            path: "C:\\bin\\agy.exe",
            version: "1.5.26",
            warning: null,
          },
        ],
      }),
      signedIn: async () => false,
    });
    const st = await ready("antigravity");
    expect(st.ready).toBe(false);
    expect(st.authLost).toBe(true);
  });
});
