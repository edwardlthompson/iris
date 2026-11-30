import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { PermissionRequest } from "@iris/adapter-acp";
import { runCliLegTurn, summarizeRequest } from "./cli-leg-run.js";
import { cursorSpec } from "./cli-leg-specs.js";
import type { ApprovalLevel } from "./approval-ladder.js";

const here = dirname(fileURLToPath(import.meta.url));
const fakeAgent = join(here, "..", "..", "adapter-acp", "fixtures", "fake-acp-agent.mjs");

/** The Cursor spec, but pointed at the fake ACP agent (a real child process). */
function fakeSpec() {
  return { ...cursorSpec(process.execPath), args: [fakeAgent] };
}

function runWith(level: ApprovalLevel, prompt: string, askPhone: (s: string) => Promise<boolean>) {
  const asked: string[] = [];
  const turn = runCliLegTurn({
    spec: fakeSpec(),
    level,
    prompt,
    cwd: here,
    idleTimeoutMs: 5_000,
    askPhone: async (summary) => {
      asked.push(summary);
      return askPhone(summary);
    },
  });
  return { turn, asked };
}

describe("runCliLegTurn", () => {
  it("never asks the phone on Turbo", async () => {
    const { turn, asked } = runWith("turbo", "perm", async () => false);
    const result = await turn.result;
    expect(asked).toEqual([]);
    expect(result.text).toContain("outcome:allow-once");
  });

  it("asks the phone before a command on Auto, and runs it when the phone allows", async () => {
    const { turn, asked } = runWith("auto", "perm", async () => true);
    const result = await turn.result;
    expect(asked).toEqual(["execute: npm test"]);
    expect(result.text).toContain("outcome:allow-once");
  });

  it("rejects the command when the phone denies it on Ask", async () => {
    const { turn, asked } = runWith("ask", "perm", async () => false);
    const result = await turn.result;
    expect(asked).toEqual(["execute: npm test"]);
    expect(result.text).toContain("outcome:reject-once");
    expect(result.permissions).toEqual([
      { title: "npm test", kind: "execute", decision: "reject" },
    ]);
  });

  it("asks on Ultra safe too, and a plain reply runs with nothing asked", async () => {
    const plain = runWith("ultra", "echo:plain", async () => true);
    const plainResult = await plain.turn.result;
    expect(plain.asked).toEqual([]);
    expect(plainResult.text).toContain("echo:plain");

    const asked = runWith("ultra", "perm", async () => true);
    await asked.turn.result;
    expect(asked.asked).toEqual(["execute: npm test"]);
  });

  it("rejects when asking the phone fails", async () => {
    const { turn } = runWith("ask", "perm", async () => {
      throw new Error("phone offline");
    });
    const result = await turn.result;
    expect(result.text).toContain("outcome:reject-once");
  });
});

describe("summarizeRequest", () => {
  it("names the kind and the title, and keeps it short", () => {
    const request = {
      id: 1,
      sessionId: "s",
      toolCall: { toolCallId: "t", title: "echo hi", kind: "execute" },
      options: [],
    } satisfies PermissionRequest;
    expect(summarizeRequest(request)).toBe("execute: echo hi");
    const long = { ...request, toolCall: { ...request.toolCall, title: "x".repeat(500) } };
    expect(summarizeRequest(long).length).toBeLessThanOrEqual(300);
  });

  it("calls a request without a kind an other tool", () => {
    const request = {
      id: 1,
      sessionId: "s",
      toolCall: { toolCallId: "t", title: "thing" },
      options: [],
    } satisfies PermissionRequest;
    expect(summarizeRequest(request)).toBe("tool: thing");
  });
});
