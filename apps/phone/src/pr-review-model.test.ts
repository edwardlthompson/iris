import { describe, expect, it } from "vitest";
import { prReviewSheetHtml, prReviewMessage } from "../www/pr-review-model.js";

describe("the PR review comments sheet (A-052)", () => {
  it("asks the host for the review comments of the current branch's pull request", () => {
    expect(prReviewMessage()).toEqual({ type: "pr_review_comments" });
  });

  it("shows the comments, with the text escaped so GitHub text cannot inject markup", () => {
    const html = prReviewSheetHtml({
      type: "pr_review_comments_result",
      ok: true,
      text: "Review comments on PR #7:\n- src/a.ts:3 — rev: <img src=x onerror=alert(1)>",
    });
    expect(html).toContain("<h3>PR review comments</h3>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<img");
    expect(html).toContain("data-close");
  });

  it("shows the reason when the comments could not be read", () => {
    const html = prReviewSheetHtml({
      type: "pr_review_comments_result",
      ok: false,
      text: "No pull request found for this branch: no pull requests found",
    });
    expect(html).toContain("No pull request found for this branch");
  });

  it("shows a fallback line when the result has no text", () => {
    expect(prReviewSheetHtml({ type: "pr_review_comments_result", ok: false })).toContain(
      "Could not read the review comments.",
    );
  });
});
