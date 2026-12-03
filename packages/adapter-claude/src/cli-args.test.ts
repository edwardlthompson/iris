import { describe, expect, it } from "vitest";
import { buildClaudeArgs } from "./cli-runtime.js";

describe("buildClaudeArgs", () => {
  it("streams JSON and skips permission prompts", () => {
    const args = buildClaudeArgs("do it");
    expect(args).toContain("stream-json");
    expect(args).toContain("--verbose");
    expect(args).toContain("--permission-mode");
    expect(args).toContain("acceptEdits");
    expect(args).not.toContain("--dangerously-skip-permissions");
    expect(args).not.toContain("bypassPermissions");
    expect(args).not.toContain("--resume");
  });

  it("adds --resume with the session id for a steer", () => {
    const args = buildClaudeArgs("change course", "claude:opus", "sess-1");
    const i = args.indexOf("--resume");
    expect(i).toBeGreaterThan(-1);
    expect(args[i + 1]).toBe("sess-1");
    expect(args).toContain("opus");
  });

  it("passes bypassPermissions when explicitly requested (e.g. Turbo approval)", () => {
    const args = buildClaudeArgs("run audit", "claude:opus", undefined, {
      viaStdin: true,
      permissionMode: "bypassPermissions",
    });
    const i = args.indexOf("--permission-mode");
    expect(i).toBeGreaterThan(-1);
    expect(args[i + 1]).toBe("bypassPermissions");
  });
});
