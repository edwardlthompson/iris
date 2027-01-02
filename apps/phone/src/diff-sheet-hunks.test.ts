// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { diffReviewHtml, rewindHunksHtml } from "../www/diff-sheet.js";

// The sheet's own click handling needs the page's shell, so these tests check the markup the handlers read (STR-05).
const hunk = (over: Record<string, unknown> = {}) => ({
  path: "README.md",
  index: 2,
  header: "@@ -28 +28 @@",
  added: 1,
  removed: 1,
  fingerprint: "abcdef0123456789",
  ...over,
});

describe("per-hunk revert sheet (STR-05)", () => {
  it("adds a Hunks button beside each checkpoint's Rewind", () => {
    const html = diffReviewHtml({
      files: [],
      checkpoints: [{ id: "cp-1", label: "before edit", at: 1 }],
    });
    expect(html).toContain('data-hunks-cp="cp-1"');
    expect(html).toContain('data-rewind-cp="cp-1"');
  });

  it("lists each hunk with the fingerprint the revert must send back", () => {
    const html = rewindHunksHtml({
      ok: true,
      checkpoint: { id: "cp-1", label: "before edit" },
      hunks: [hunk()],
      total: 1,
    });
    expect(html).toContain("data-hunk-revert");
    expect(html).toContain('data-cp="cp-1"');
    expect(html).toContain('data-path="README.md"');
    expect(html).toContain('data-index="2"');
    expect(html).toContain('data-fingerprint="abcdef0123456789"');
    expect(html).toContain("hunk 2");
    expect(html).toContain("<h3>Hunks since before edit</h3>");
  });

  it("escapes a file name and a label so they cannot break the markup", () => {
    const html = rewindHunksHtml({
      ok: true,
      checkpoint: { id: "cp-1", label: "<b>x</b>" },
      hunks: [hunk({ path: 'a"><img src=x>.md' })],
      total: 1,
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain("a&quot;&gt;&lt;img src=x&gt;.md");
  });

  it("shows the host's reason when the list fails", () => {
    expect(rewindHunksHtml({ ok: false, error: "No checkpoint found for this repo." })).toContain(
      "No checkpoint found for this repo.",
    );
  });

  it("says so when no file differs, and shows how many are hidden past the cap", () => {
    expect(
      rewindHunksHtml({ ok: true, checkpoint: { id: "cp-1", label: "x" }, hunks: [], total: 0 }),
    ).toContain("No tracked file differs from this checkpoint.");
    expect(
      rewindHunksHtml({
        ok: true,
        checkpoint: { id: "cp-1", label: "x" },
        hunks: [hunk()],
        total: 250,
      }),
    ).toContain("Showing 1 of 250.");
  });
});
