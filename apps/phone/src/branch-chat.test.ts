import { describe, expect, it } from "vitest";
import { branchStatus, branchTargetOf, canBranch } from "../www/branch-chat.js";
import { resolveClientSlash } from "../www/slash-preview.js";

describe("branch this chat", () => {
  it("is offered only when the host said the active agent can fork", () => {
    expect(canBranch({ cursor: true, grok: false }, "cursor")).toBe(true);
    expect(canBranch({ cursor: true, grok: false }, "grok")).toBe(false);
    expect(canBranch({ cursor: true }, "codex")).toBe(false);
    expect(canBranch(null, "cursor")).toBe(false);
    expect(canBranch({ cursor: true }, "")).toBe(false);
  });

  it("resolves /branch only when branching is available", () => {
    expect(resolveClientSlash("/branch")).toBeNull();
    expect(resolveClientSlash("/branch", { canBranch: false })).toBeNull();
    expect(resolveClientSlash("/branch", { canBranch: true })?.action).toBe("branch_chat");
  });

  it("reports the host's answer", () => {
    expect(branchStatus({ ok: true }, "iris")).toContain("Branch ready in iris");
    expect(branchStatus({ ok: false, reason: "Send a message first." }, "iris")).toBe(
      "Send a message first.",
    );
    expect(branchStatus(null, "iris")).toBe("This agent cannot branch a chat.");
  });
});

describe("branch from a reply", () => {
  it("targets a reply only when the host said its leg can branch and the reply has a message id", () => {
    const item = { k: "assistant", t: "x", branch: { leg: "antigravity", atMessageId: "m-9" } };
    expect(branchTargetOf(item, { antigravity: true })).toEqual({
      leg: "antigravity",
      atMessageId: "m-9",
    });
    expect(branchTargetOf(item, { antigravity: false })).toBeNull();
    expect(branchTargetOf(item, null)).toBeNull();
    expect(branchTargetOf({ k: "assistant", t: "x" }, { antigravity: true })).toBeNull();
    expect(
      branchTargetOf(
        { ...item, branch: { leg: "antigravity", atMessageId: "" } },
        { antigravity: true },
      ),
    ).toBeNull();
  });
});
