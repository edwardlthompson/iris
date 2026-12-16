import { describe, expect, it } from "vitest";
import {
  RULE_FILES,
  quickRulesProblem,
  ruleFile,
  rulesRequestMessage,
  rulesSaveMessage,
  savedLine,
} from "../www/rules-model.js";

describe("Repo rules sheet model (A-024, A-027, A-079)", () => {
  it("lists the two rule files, with the path the host reads", () => {
    expect(RULE_FILES.map((f) => f.key)).toEqual(["permissions", "hooks"]);
    expect(ruleFile("permissions")?.path).toBe(".iris/permissions.json");
    expect(ruleFile("hooks")?.path).toBe(".iris/hooks.json");
    expect(ruleFile("../etc")).toBeNull();
  });

  it("builds the get and save messages for a known file, and none for an unknown one", () => {
    expect(rulesRequestMessage("hooks")).toEqual({ type: "repo_rules_get", file: "hooks" });
    expect(rulesSaveMessage("permissions", '{"deny":[]}')).toEqual({
      type: "repo_rules_save",
      file: "permissions",
      text: '{"deny":[]}',
    });
    expect(rulesRequestMessage("nope")).toBeNull();
    expect(rulesSaveMessage("nope", "{}")).toBeNull();
  });

  it("catches empty text, text that is not JSON and a JSON list before the host is asked", () => {
    expect(quickRulesProblem("   ")).toContain("empty");
    expect(quickRulesProblem("{ allow: [")).toContain("not valid JSON");
    expect(quickRulesProblem("[]")).toContain("one JSON object");
    expect(quickRulesProblem("{}")).toBeNull();
  });

  it("words the save reply, with the host's reason when it refuses", () => {
    expect(savedLine({ ok: true, path: ".iris/hooks.json" })).toBe(
      "Saved .iris/hooks.json. The rules apply from the next step.",
    );
    expect(savedLine({ ok: false, error: "Unknown tool in the rule read_file:src/." })).toContain(
      "Unknown tool in the rule",
    );
    expect(savedLine(null)).toContain("Not saved");
  });
});
