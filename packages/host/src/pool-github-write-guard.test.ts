import { describe, expect, it } from "vitest";
import { commandGuardReason } from "./pool-guard-commands.js";

const none = new Set<string>();

describe("commandGuardReason: GitHub writes", () => {
  it("refuses pull request merges, closes and edits unless the request asks for a git write", () => {
    expect(commandGuardReason("gh pr merge 119 --squash", none)).toMatch(/GitHub writes/);
    expect(commandGuardReason("gh pr close 117", none)).toMatch(/GitHub writes/);
    expect(commandGuardReason("gh pr edit 110 --title x", none)).toMatch(/GitHub writes/);
  });

  it("refuses issue, release and repository writes", () => {
    expect(commandGuardReason('gh issue create --title "x"', none)).toMatch(/GitHub writes/);
    expect(commandGuardReason("gh release create v1.2.0", none)).toMatch(/GitHub writes/);
    expect(commandGuardReason("gh repo edit --visibility public", none)).toMatch(/GitHub writes/);
  });

  it("refuses API calls that write, and allows reads", () => {
    expect(commandGuardReason("gh api -X PATCH repos/a/b", none)).toMatch(/GitHub writes/);
    expect(commandGuardReason("gh api repos/a/b -f title=x", none)).toMatch(/GitHub writes/);
    expect(commandGuardReason("gh api repos/a/b/pulls", none)).toBeNull();
  });

  it("allows read-only GitHub queries", () => {
    expect(commandGuardReason("gh pr list --state open --json number,title", none)).toBeNull();
    expect(commandGuardReason("gh pr view 119 --json title,state", none)).toBeNull();
    expect(commandGuardReason("gh issue list --state open", none)).toBeNull();
  });

  it("allows a GitHub write when the request asked for a git write", () => {
    expect(
      commandGuardReason("gh release create v1.2.0", none, { allowGitWrite: true }),
    ).toBeNull();
  });
});
