import { describe, expect, it } from "vitest";
import { isGitPushCommand, pushGateAsks, routineHasPushGate } from "./push-gate.js";

describe("isGitPushCommand (FU-01 push gate)", () => {
  it.each([
    "git push",
    "git push origin main",
    "git push --force-with-lease origin HEAD:feature",
    'git -C "my repo" push',
    "git -C /work/repo push origin x",
    "git -c user.name=x push",
    "git --no-pager push",
    "cd repo && git push",
    "echo ok; git push origin x",
    "true || git push",
    'sh -c "git push"',
    "echo $(git push)",
    "GIT PUSH origin x",
    "git\tpush",
  ])("asks for %s", (cmd) => {
    expect(isGitPushCommand(cmd)).toBe(true);
  });

  it.each([
    "git status",
    "git log --grep push",
    "git pushd",
    'echo "push later"',
    "git diff --stat",
    "npm run push-docs",
    "",
  ])("does not ask for %s", (cmd) => {
    expect(isGitPushCommand(cmd)).toBe(false);
  });

  it("finds a push on a later line of a multi-line command", () => {
    expect(isGitPushCommand("npm test\ngit push origin x")).toBe(true);
  });
});

describe("pushGateAsks", () => {
  it("never asks when the gate is off", () => {
    expect(pushGateAsks(false, "propose_command", { command: "git push" })).toBe(false);
    expect(pushGateAsks(false, "mcp_call", {})).toBe(false);
  });

  it("asks for a push command when the gate is on, whatever else runs", () => {
    expect(pushGateAsks(true, "propose_command", { command: "git push origin x" })).toBe(true);
    expect(pushGateAsks(true, "propose_command", { command: "pnpm test" })).toBe(false);
  });

  it("asks for every MCP call when the gate is on, because a server can push", () => {
    expect(pushGateAsks(true, "mcp_call", { server: "github", tool: "push_files" })).toBe(true);
  });

  it("does not gate file edits, which never push", () => {
    expect(pushGateAsks(true, "edit_file", { path: "a.ts" })).toBe(false);
    expect(pushGateAsks(true, "write_file", { path: "a.ts" })).toBe(false);
  });
});

describe("routineHasPushGate", () => {
  it("gates a git routine that has a follow-through loop", () => {
    expect(routineHasPushGate({ kind: "git", followThrough: { maxAttempts: 3 } })).toBe(true);
  });

  it("does not gate a schedule, a plain git routine, or any other kind", () => {
    expect(routineHasPushGate({ kind: "schedule" })).toBe(false);
    expect(routineHasPushGate({ kind: "git" })).toBe(false);
    expect(routineHasPushGate({ kind: "webhook", followThrough: {} })).toBe(false);
  });
});
