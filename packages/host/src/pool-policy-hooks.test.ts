import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HOOK_EVENTS, runLifecycleHook } from "./pool-policy.js";

// A command that exits with the given code, in PowerShell on Windows and sh elsewhere.
const exitWith = (code: number) => `exit ${code}`;

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-hooks-lifecycle-"));
  mkdirSync(join(root, ".iris"), { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function writeHooks(hooks: Record<string, string[]>): void {
  writeFileSync(join(root, ".iris", "hooks.json"), JSON.stringify(hooks), "utf8");
}

describe("lifecycle hooks (A-080)", () => {
  it("names UserPromptSubmit among the events the runtime runs", () => {
    expect(HOOK_EVENTS).toContain("UserPromptSubmit");
    expect(HOOK_EVENTS).toContain("Stop");
  });

  it("a UserPromptSubmit hook that fails blocks the prompt, as a PreToolUse hook does", async () => {
    writeHooks({ UserPromptSubmit: [exitWith(3)] });
    const res = await runLifecycleHook("UserPromptSubmit", { text: "hello" }, root);
    expect(res.blocked).toBe(true);
    expect(res.message).toBeTruthy();
  });

  it("a Stop hook that fails does not block, because the turn is already over", async () => {
    writeHooks({ Stop: [exitWith(3)] });
    const res = await runLifecycleHook("Stop", {}, root);
    expect(res.blocked).toBe(false);
  });

  it("a PostToolUse hook that fails does not block", async () => {
    writeHooks({ PostToolUse: [exitWith(3)] });
    const res = await runLifecycleHook("PostToolUse", {}, root);
    expect(res.blocked).toBe(false);
  });

  it("a PreToolUse hook that fails still blocks, as before", async () => {
    writeHooks({ PreToolUse: [exitWith(3)] });
    const res = await runLifecycleHook("PreToolUse", {}, root);
    expect(res.blocked).toBe(true);
  });

  it("a hook that succeeds blocks nothing", async () => {
    writeHooks({ UserPromptSubmit: [exitWith(0)] });
    const res = await runLifecycleHook("UserPromptSubmit", { text: "hello" }, root);
    expect(res.blocked).toBe(false);
  });
});
