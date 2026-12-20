import { describe, expect, it } from "vitest";
import { readingNudge, wantsTestsFirst } from "./pool-nudge.js";

describe("wantsTestsFirst", () => {
  it.each([
    "Work test-first and quote exact output.",
    "STEP 1: TESTS FIRST. Write them all, run them.",
    "Write the tests first, then the code.",
    "Please keep this test first and small.",
    "tests-first please",
  ])("is true for %j", (prompt) => {
    expect(wantsTestsFirst(prompt)).toBe(true);
  });

  it.each([
    "Fix the typo in README.md",
    "Run the tests after the change and report the count.",
    "The first test failed, so fix it.",
    "Latest first, then older ones.",
    "",
  ])("is false for %j", (prompt) => {
    expect(wantsTestsFirst(prompt)).toBe(false);
  });
});

describe("readingNudge", () => {
  it("keeps the old wording for an ordinary brief", () => {
    expect(readingNudge("Fix the typo in README.md", true)).toBe(
      "You have read the relevant files. Stop researching—apply the fix decisively with edit_file or write_file now and verify with propose_command.",
    );
    expect(readingNudge("Fix the typo in README.md", false)).toBe(
      "You have the lines. Call edit_file or write_file now. Do not read again.",
    );
  });

  it("asks for the failing tests, not the fix, when the brief says tests first", () => {
    const turbo = readingNudge("STEP 1: TESTS FIRST. Write them all.", true);
    expect(turbo).toContain("tests first");
    expect(turbo).toContain("write the failing tests now");
    expect(turbo).toContain("only after that");
    expect(turbo).not.toContain("apply the fix decisively");
    const plain = readingNudge("Work test-first.", false);
    expect(plain).toContain("tests first");
    expect(plain).toContain("write the failing tests now");
    expect(plain).not.toContain("Call edit_file or write_file now");
  });
});
