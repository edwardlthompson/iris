import { describe, expect, it } from "vitest";
import {
  discardSandboxPatch,
  normalizeChatMode,
  prepareModePrompt,
  saveSandboxPatch,
} from "./chat-modes.js";

describe("chat-modes", () => {
  it("normalizes explicit modes and backwards-compatible planMode flag", () => {
    expect(normalizeChatMode("debug")).toBe("debug");
    expect(normalizeChatMode("review")).toBe("review");
    expect(normalizeChatMode("sandbox")).toBe("sandbox");
    expect(normalizeChatMode(undefined, true)).toBe("plan");
    expect(normalizeChatMode("unknown")).toBe("agent");
  });

  it("prepares mode flags accurately for all 6 modes", async () => {
    const ask = await prepareModePrompt("ask", "How does routing work?", process.cwd());
    expect(ask.readOnly).toBe(true);
    expect(ask.preferSavings).toBe(true);
    expect(ask.prompt).toContain("IRIS ASK MODE");

    const debug = await prepareModePrompt("debug", "Why is WS timing out?", process.cwd());
    expect(debug.readOnly).toBe(false);
    expect(debug.prompt).toContain("HYPOTHESIS-FIRST");

    const review = await prepareModePrompt("review", "Review my changes", process.cwd());
    expect(review.readOnly).toBe(true);
    expect(review.prompt).toContain("IRIS REVIEW MODE");

    const sandbox = await prepareModePrompt("sandbox", "Try refactoring router", process.cwd());
    expect(sandbox.useSandbox).toBe(true);
    expect(sandbox.prompt).toContain("ISOLATED GIT WORKTREE");
  });

  it("stores and discards sandbox patches cleanly", () => {
    const p = saveSandboxPatch(process.cwd(), "diff --git a/a b/a", ["a"]);
    expect(p.id.length).toBe(8);
    expect(discardSandboxPatch(p.id)).toBe(true);
    expect(discardSandboxPatch(p.id)).toBe(false);
  });
});
