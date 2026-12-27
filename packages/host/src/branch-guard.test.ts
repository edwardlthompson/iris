import { describe, expect, it } from "vitest";
import { checkBotBranchPush, isProtectedBranch } from "./branch-guard.js";

describe("protected-branch push guard (S93-11 / agent-guardrails 0BSD)", () => {
  it("refuses pushes to main, master, HEAD:main, and release/* from a bot", () => {
    expect(isProtectedBranch("main")).toBe(true);
    expect(isProtectedBranch("refs/heads/release/1.9")).toBe(true);

    const direct = checkBotBranchPush({ branch: "main" });
    expect(direct.allowed).toBe(false);
    if (!direct.allowed) expect(direct.reason).toContain("main");

    expect(checkBotBranchPush({ command: "git push origin main" }).allowed).toBe(false);
    expect(checkBotBranchPush({ command: "git push origin HEAD:refs/heads/main" }).allowed).toBe(
      false,
    );
    expect(checkBotBranchPush({ branch: "master", command: "git push" }).allowed).toBe(false);
  });

  it("allows pushes to sprint and feature branches", () => {
    expect(checkBotBranchPush({ branch: "sprint/92-adapt" }).allowed).toBe(true);
    expect(
      checkBotBranchPush({ branch: "main", command: "git push origin sprint/92-adapt" }).allowed,
    ).toBe(true);
    expect(checkBotBranchPush({ command: "git push origin feat/local-score" }).allowed).toBe(true);
  });
});
