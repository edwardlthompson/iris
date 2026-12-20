/** A brief that asks for tests before code: "test first", "tests first", "test-first", "tests-first", in any case. */
const TEST_FIRST_RE = /\btests?[\s-]+first\b/i;

export function wantsTestsFirst(prompt: string): boolean {
  return TEST_FIRST_RE.test(prompt);
}

/**
 * The one-time push to stop reading and start writing. A brief that asks for tests first gets a push to write the failing
 * tests, not the fix: the plain wording ("apply the fix decisively") sent a test-first brief straight to the main code.
 */
export function readingNudge(prompt: string, turbo: boolean): string {
  if (wantsTestsFirst(prompt)) {
    return turbo
      ? "You have read the relevant files. Stop researching. This brief asks for tests first: write the failing tests now with write_file or edit_file, run them and show them failing, and change the main code only after that."
      : "You have the lines. This brief asks for tests first: write the failing tests now with write_file or edit_file. Do not read again, and change the main code only after the tests have run.";
  }
  return turbo
    ? "You have read the relevant files. Stop researching—apply the fix decisively with edit_file or write_file now and verify with propose_command."
    : "You have the lines. Call edit_file or write_file now. Do not read again.";
}
