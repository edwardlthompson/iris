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

  it("grants read access to each extra folder with --add-dir", () => {
    const args = buildClaudeArgs("look at it", undefined, undefined, {
      viaStdin: true,
      addDirs: ["/home/u/.iris/images-host/chat-attachments"],
    });
    const i = args.indexOf("--add-dir");
    expect(i).toBeGreaterThan(-1);
    expect(args[i + 1]).toBe("/home/u/.iris/images-host/chat-attachments");
  });

  it("adds no --add-dir when no folders are given", () => {
    expect(buildClaudeArgs("plain")).not.toContain("--add-dir");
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
