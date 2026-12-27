import { describe, expect, it } from "vitest";
import { StuckDetector } from "./pool-guard-repeat.js";

/**
 * #160: the no-progress detector must count one failing call with one named error across the recent window, even when
 * edits, reads or other results come between the failures. Only a success of that same call clears its count.
 */

const build = JSON.stringify({ command: "pnpm build" });
const verify = JSON.stringify({ command: "npm run verify" });
const editArgs = (n: number) => JSON.stringify({ path: "src/a.ts", new: `v${n}` });
const buildFailure = (
  ms: number,
  line = "error TS2339: Property 'x' does not exist on type 'Y'.",
) => `[exit=1 duration=${ms}ms cwd=C:/repo]\nsrc/a.ts(3,5): ${line}`;

describe("StuckDetector counts a failing call across the recent window (#160)", () => {
  it("stops on the third identical named failure even with an edit and a read between them", () => {
    const d = new StuckDetector();
    expect(d.recordAction("propose_command", build, buildFailure(812), true).stuck).toBe(false);
    expect(d.recordAction("edit_file", editArgs(1), "Edited src/a.ts (edit 1)", false).stuck).toBe(
      false,
    );
    expect(d.recordAction("propose_command", build, buildFailure(790), true).stuck).toBe(false);
    expect(
      d.recordAction("read_file", '{"path":"src/a.ts"}', "1|export const x = 1", false).stuck,
    ).toBe(false);
    expect(d.recordAction("edit_file", editArgs(2), "Edited src/a.ts (edit 2)", false).stuck).toBe(
      false,
    );
    const third = d.recordAction("propose_command", build, buildFailure(905), true);
    expect(third.stuck).toBe(true);
    expect(third.kind).toBe("repeat_action_error");
    expect(third.reason).toBe(
      'Repeated failing call "propose_command" 3 times with the same error.',
    );
  });

  it("does not stop while each failure names a different error", () => {
    const d = new StuckDetector();
    d.recordAction(
      "propose_command",
      build,
      buildFailure(812, "error TS2339: Property 'x' does not exist."),
      true,
    );
    d.recordAction("edit_file", editArgs(1), "Edited src/a.ts (edit 1)", false);
    d.recordAction(
      "propose_command",
      build,
      buildFailure(790, "error TS2322: Type 'string' is not assignable to type 'number'."),
      true,
    );
    d.recordAction("edit_file", editArgs(2), "Edited src/a.ts (edit 2)", false);
    expect(
      d.recordAction(
        "propose_command",
        build,
        buildFailure(905, "error TS2304: Cannot find name 'z'."),
        true,
      ).stuck,
    ).toBe(false);
  });

  it("starts the count over once the same call succeeds", () => {
    const d = new StuckDetector();
    d.recordAction("propose_command", build, buildFailure(812), true);
    d.recordAction("edit_file", editArgs(1), "Edited src/a.ts (edit 1)", false);
    d.recordAction("propose_command", build, buildFailure(790), true);
    d.recordAction("propose_command", build, "Build succeeded in 4.1s", false);
    d.recordAction("edit_file", editArgs(2), "Edited src/a.ts (edit 2)", false);
    expect(d.recordAction("propose_command", build, buildFailure(905), true).stuck).toBe(false);
  });

  it("leaves failures that name no error alone, since every opaque failure looks the same", () => {
    const d = new StuckDetector();
    const opaque = (ms: number) => `[exit=1 duration=${ms}ms cwd=C:/repo]\n(no output)`;
    d.recordAction("propose_command", build, opaque(812), true);
    d.recordAction("edit_file", editArgs(1), "Edited src/a.ts (edit 1)", false);
    d.recordAction("propose_command", build, opaque(790), true);
    d.recordAction("edit_file", editArgs(2), "Edited src/a.ts (edit 2)", false);
    expect(d.recordAction("propose_command", build, opaque(905), true).stuck).toBe(false);
  });

  it("forgets a failure that has slid out of the 12-step window", () => {
    const d = new StuckDetector();
    d.recordAction("propose_command", build, buildFailure(812), true);
    for (let i = 0; i < 12; i += 1) {
      d.recordAction("read_file", `{"path":"f${i}.ts"}`, `1|line ${i}`, false);
    }
    expect(d.recordAction("propose_command", build, buildFailure(790), true).stuck).toBe(false);
    d.recordAction("edit_file", editArgs(1), "Edited src/a.ts (edit 1)", false);
    // The first failure is outside the window now, so this is the second that counts, not the third.
    expect(d.recordAction("propose_command", build, buildFailure(905), true).stuck).toBe(false);
    d.recordAction("edit_file", editArgs(2), "Edited src/a.ts (edit 2)", false);
    expect(d.recordAction("propose_command", build, buildFailure(911), true).stuck).toBe(true);
  });

  it("gives a read-only check its longer allowance of six failures", () => {
    const d = new StuckDetector();
    // Vitest's own layout: a FAIL line, then the AssertionError line (the error-line pattern is anchored at line start).
    const verifyFailure =
      "[exit=1 duration=812ms cwd=C:/repo]\nFAIL  src/a.test.ts > sums the totals\nAssertionError: expected 2 to be 3";
    for (let i = 1; i <= 5; i += 1) {
      expect(d.recordAction("propose_command", verify, verifyFailure, true).stuck).toBe(false);
      d.recordAction("edit_file", editArgs(i), `Edited src/a.ts (edit ${i})`, false);
    }
    expect(d.recordAction("propose_command", verify, verifyFailure, true).stuck).toBe(true);
  });
});
