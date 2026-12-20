import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ApprovalLevel } from "./approval-ladder.js";
import { runCliLegTurn } from "./cli-leg-run.js";
import { codexSpec } from "./codex-leg.js";

const here = dirname(fileURLToPath(import.meta.url));
const fakeAgent = join(here, "..", "..", "adapter-acp", "fixtures", "fake-acp-agent.mjs");

// Codex 0.176.0 and newer send each approval to the user by default instead of to its own reviewer. On the Codex leg
// that request arrives as session/request_permission, which the fake agent sends for the "perm" prompt.
function runCodex(level: ApprovalLevel, allow: boolean) {
  const asked: string[] = [];
  const turn = runCliLegTurn({
    spec: { ...codexSpec(process.execPath), args: [fakeAgent] },
    level,
    prompt: "perm",
    cwd: here,
    idleTimeoutMs: 5_000,
    askPhone: async (summary) => {
      asked.push(summary);
      return allow;
    },
  });
  return { turn, asked };
}

describe("Codex approval requests", () => {
  it("go to the phone on Auto and run when the phone allows", async () => {
    const { turn, asked } = runCodex("auto", true);
    const result = await turn.result;
    expect(asked).toEqual(["execute: npm test"]);
    expect(result.text).toContain("outcome:allow-once");
  });

  it("are refused when the phone denies them on Ask", async () => {
    const { turn, asked } = runCodex("ask", false);
    const result = await turn.result;
    expect(asked).toEqual(["execute: npm test"]);
    expect(result.text).toContain("outcome:reject-once");
  });

  it("are allowed without asking on Turbo", async () => {
    const { turn, asked } = runCodex("turbo", false);
    const result = await turn.result;
    expect(asked).toEqual([]);
    expect(result.text).toContain("outcome:allow-once");
  });
});
