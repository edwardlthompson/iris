import { describe, expect, it } from "vitest";
import { botToolKind } from "./approval-ladder.js";
import { READ_ONLY_OMIT } from "./bot-profiles.js";
import { POOL_TOOLS } from "./pool-tools.js";

describe("ast_rewrite is wired into the agent (A-006)", () => {
  it("is offered to the agent as a tool with the callee, replacement and apply arguments", () => {
    const tool = POOL_TOOLS.find((t) => t.function.name === "ast_rewrite");
    expect(tool).toBeDefined();
    expect(Object.keys(tool?.function.parameters.properties ?? {})).toEqual(
      expect.arrayContaining(["path", "callee", "replacement", "apply"]),
    );
    expect(tool?.function.parameters.required).toEqual(["path", "callee", "replacement"]);
  });

  it("counts as an edit for approvals, like edit_file", () => {
    expect(botToolKind("ast_rewrite")).toBe("edit");
    expect(botToolKind("edit_file")).toBe("edit");
  });

  it("is left out of read-only repo bots, which may not change files", () => {
    expect(READ_ONLY_OMIT).toContain("ast_rewrite");
  });
});
