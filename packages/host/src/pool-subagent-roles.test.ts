import { describe, expect, it } from "vitest";
import { resolveSubagentRole, SUBAGENT_ROLES } from "./pool-subagent-roles.js";

describe("subagent roles (A-039)", () => {
  it("explore and plan are read-only, and general is not", () => {
    expect(resolveSubagentRole("explore", 0)).toMatchObject({ label: "explore", readOnly: true });
    expect(resolveSubagentRole("Plan", 1)).toMatchObject({ label: "plan", readOnly: true });
    expect(resolveSubagentRole("general", 2)).toMatchObject({ label: "general", readOnly: false });
  });

  it("keeps a free-text role as a label with the write tools, as before", () => {
    expect(resolveSubagentRole("Auth reviewer", 0)).toMatchObject({
      label: "Auth reviewer",
      readOnly: false,
      guide: "",
    });
  });

  it("names a missing role by its place in the list", () => {
    expect(resolveSubagentRole(undefined, 2)).toMatchObject({ label: "Worker 3", readOnly: false });
    expect(resolveSubagentRole("   ", 0)).toMatchObject({ label: "Worker 1", readOnly: false });
  });

  it("does not take a JavaScript property name for a role", () => {
    expect(resolveSubagentRole("constructor", 0)).toMatchObject({
      label: "constructor",
      readOnly: false,
    });
    expect(resolveSubagentRole("__proto__", 0)).toMatchObject({ readOnly: false });
  });

  it("gives each known role a guide line for its prompt", () => {
    for (const name of Object.keys(SUBAGENT_ROLES)) {
      expect(typeof SUBAGENT_ROLES[name]?.guide).toBe("string");
    }
    expect(resolveSubagentRole("explore", 0).guide).toMatch(/change nothing/i);
  });
});
