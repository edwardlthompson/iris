import { describe, expect, it } from "vitest";
import { commentOnGithubIssue, fetchGithubIssue } from "./ci-autofix.js";
import { computeContextBreakdown } from "./context-breakdown.js";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import { HOOK_EVENTS } from "./pool-policy.js";

describe("Code Bot Wave 4 modules", () => {
  it("declares full lifecycle hook events (A-047)", () => {
    for (const ev of [
      "PreToolUse",
      "PostToolUse",
      "UserPromptSubmit",
      "Stop",
      "SessionStart",
      "SessionEnd",
      "PreCompact",
      "SubagentStart",
      "SubagentStop",
      "Notification",
      "PermissionRequest",
      "WorktreeCreate",
      "WorktreeRemove",
    ]) {
      expect(HOOK_EVENTS).toContain(ev);
    }
  });

  it("computes context token breakdown by category (A-053)", async () => {
    const bd = computeContextBreakdown(process.cwd());
    expect(bd.totalChars).toBeGreaterThan(0);
    expect(bd.estTotalTokens).toBe(Math.ceil(bd.totalChars / 4));
    expect(bd.categories.map((c) => c.category)).toContain("tools_schema");

    const sent: Array<Record<string, unknown>> = [];
    await handleCodeExtraMessage({ type: "context_breakdown" }, (p) => sent.push(p), {
      root: process.cwd(),
    });
    expect(sent[0]).toMatchObject({ type: "context_breakdown_result" });
  });

  it("validates issue numbers safely in issue-to-PR helpers (A-032)", async () => {
    expect((await fetchGithubIssue(process.cwd(), 0)).ok).toBe(false);
    expect((await commentOnGithubIssue(process.cwd(), -5, "hi")).ok).toBe(false);
  });
});
