import { describe, expect, it } from "vitest";
import { coAuthorBadgeHtml } from "../www/commit-receipt-model.js";

// The status line after a commit shows the Iris logo and name when Iris is a co-author of that commit.
describe("the co-author badge after a commit", () => {
  it("shows the Iris logo and the name when Iris is a co-author", () => {
    const html = coAuthorBadgeHtml(["Iris"]);
    expect(html).toContain("icon-512.png");
    expect(html).toContain("Co-authored by");
    expect(html).toContain("<b>Iris</b>");
  });

  it("shows nothing when Iris is not a co-author", () => {
    expect(coAuthorBadgeHtml([])).toBe("");
    expect(coAuthorBadgeHtml(undefined)).toBe("");
    expect(coAuthorBadgeHtml(["Someone Else"])).toBe("");
  });

  it("gives the logo empty alt text, so the name is read once", () => {
    expect(coAuthorBadgeHtml(["Iris"])).toContain('alt=""');
  });
});
