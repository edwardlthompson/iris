import { describe, expect, it } from "vitest";
import { gitHelperRefusal, requestsGitWrite } from "./pool-guard-commands.js";

describe("requestsGitWrite", () => {
  it("reads an affirmative request for a commit, push, release or tag", () => {
    expect(requestsGitWrite("Commit the finished fixes to main.")).toBe(true);
    expect(requestsGitWrite("Push the change when the checks pass.")).toBe(true);
    expect(requestsGitWrite("Cut a release and tag it.")).toBe(true);
  });

  it("does not read a negated mention as a request", () => {
    expect(requestsGitWrite("Do not push. Leave every change uncommitted.")).toBe(false);
    expect(requestsGitWrite("Do not publish a release.")).toBe(false);
    expect(requestsGitWrite("Never commit secrets or .env files.")).toBe(false);
    expect(requestsGitWrite("Don't push to origin.")).toBe(false);
    expect(requestsGitWrite("No push, no tag.")).toBe(false);
  });

  it("reads an affirmative request that follows a negated sentence", () => {
    expect(requestsGitWrite("Do not change the docs. Commit the result.")).toBe(true);
  });

  it("ignores words that only contain the keyword", () => {
    expect(requestsGitWrite("Fix the uncommitted files list.")).toBe(false);
    expect(requestsGitWrite("Read the tagline and the pushbutton copy.")).toBe(false);
  });

  it("does not read a plain build-plan request as a write", () => {
    expect(requestsGitWrite("Work every open item in BUILD_PLAN.md and record each outcome.")).toBe(
      false,
    );
  });
});

describe("gitHelperRefusal", () => {
  it("refuses commit and PR or MR creation when the request did not ask for a git write", () => {
    expect(gitHelperRefusal("commit", false)).toMatch(/^Rejected: git_helper commit/);
    expect(gitHelperRefusal("create_pr", false)).toMatch(/^Rejected: git_helper create_pr/);
    expect(gitHelperRefusal("create_mr", false)).toMatch(/^Rejected: git_helper create_mr/);
  });

  it("allows those actions when the request asked for a git write", () => {
    expect(gitHelperRefusal("commit", true)).toBeNull();
    expect(gitHelperRefusal("create_pr", true)).toBeNull();
  });

  it("always allows the read-only actions", () => {
    expect(gitHelperRefusal("conflicts", false)).toBeNull();
    expect(gitHelperRefusal("review_comments", false)).toBeNull();
  });
});
