import { describe, expect, it } from "vitest";
import { forgetReadsOf, readCacheKey } from "./pool-read-cache.js";

describe("readCacheKey", () => {
  it("treats ./, slashes and case as the same file", () => {
    expect(readCacheKey("", "./Docs\\Plan.md", "", "")).toBe(
      readCacheKey(undefined, "docs/plan.md", undefined, undefined),
    );
  });

  it("keeps a repo's copy of a file apart from the locked repo's copy", () => {
    expect(readCacheKey("Argus", "a.txt", "", "")).not.toBe(readCacheKey("", "a.txt", "", ""));
  });

  it("keeps different windows of one file apart", () => {
    expect(readCacheKey("", "a.txt", "1", "20")).not.toBe(readCacheKey("", "a.txt", "", ""));
  });
});

describe("forgetReadsOf", () => {
  it("forgets every window of a root-level file, the case that never matched before", () => {
    const seen = new Set([
      readCacheKey("", "BUILD_PLAN.md", "", ""),
      readCacheKey("", "BUILD_PLAN.md", "1", "50"),
    ]);
    forgetReadsOf(seen, "BUILD_PLAN.md", "");
    expect(seen.size).toBe(0);
  });

  it("forgets a nested file and leaves other files alone", () => {
    const keep = readCacheKey("", "docs/other.md", "", "");
    const seen = new Set([readCacheKey("", "docs/plan.md", "", ""), keep]);
    forgetReadsOf(seen, "docs/plan.md");
    expect([...seen]).toEqual([keep]);
  });

  it("forgets only the named repo's copy of a file", () => {
    const local = readCacheKey("", "a.txt", "", "");
    const other = readCacheKey("Argus", "a.txt", "", "");
    const seen = new Set([local, other]);
    forgetReadsOf(seen, "a.txt", "Argus");
    expect([...seen]).toEqual([local]);
  });

  it("does nothing when the file was never read", () => {
    const seen = new Set([readCacheKey("", "a.txt", "", "")]);
    forgetReadsOf(seen, "b.txt");
    expect(seen.size).toBe(1);
  });
});
