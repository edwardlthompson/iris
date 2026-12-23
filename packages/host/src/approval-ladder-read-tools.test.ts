import { describe, expect, it } from "vitest";
import { botToolKind, needsPhoneApproval } from "./approval-ladder.js";

describe("read-only bot tools in the approval ladder", () => {
  it.each(["list_repos", "git_diff", "load_skill", "inspect_document"])(
    "%s is a read and runs without asking at Ask and Auto",
    (name) => {
      expect(botToolKind(name)).toBe("read");
      expect(needsPhoneApproval("ask", botToolKind(name))).toBe(false);
      expect(needsPhoneApproval("auto", botToolKind(name))).toBe(false);
    },
  );

  it.each(["semantic_search", "get_outline", "find_references"])(
    "%s is a search and runs without asking at Ask",
    (name) => {
      expect(botToolKind(name)).toBe("search");
      expect(needsPhoneApproval("ask", botToolKind(name))).toBe(false);
    },
  );

  it("still asks before a command or an edit at Ask", () => {
    expect(needsPhoneApproval("ask", botToolKind("propose_command"))).toBe(true);
    expect(needsPhoneApproval("ask", botToolKind("edit_file"))).toBe(true);
  });

  it("Ultra safe still asks before a read", () => {
    expect(needsPhoneApproval("ultra", botToolKind("list_repos"))).toBe(true);
  });
});
