import { describe, expect, it } from "vitest";
import { StuckDetector } from "./pool-guard-repeat.js";

describe("StuckDetector warns before it stops an identical-result loop", () => {
  it("warns on the second identical call and stops on the third", () => {
    const sd = new StuckDetector();
    const args = '{"path":"a.txt"}';
    const first = sd.recordAction("read_file", args, "1|hello", false);
    const second = sd.recordAction("read_file", args, "1|hello", false);
    const third = sd.recordAction("read_file", args, "1|hello", false);
    expect(first).toEqual({ stuck: false });
    expect(second.stuck).toBe(false);
    expect(second.warning).toContain('"read_file" returned the same result twice');
    expect(third.stuck).toBe(true);
    expect(third.kind).toBe("repeat_action_obs");
  });

  it("gives no warning when the result changes between calls", () => {
    const sd = new StuckDetector();
    sd.recordAction("read_file", '{"path":"a.txt"}', "1|hello", false);
    const second = sd.recordAction("read_file", '{"path":"a.txt"}', "1|bye", false);
    expect(second.warning).toBeUndefined();
  });

  it("leaves failing calls to the failure counter, which has its own warning", () => {
    const sd = new StuckDetector();
    const args = '{"path":"a.txt"}';
    sd.recordAction("edit_file", args, "Edit failed: nope", true);
    const second = sd.recordAction("edit_file", args, "Edit failed: nope", true);
    expect(second.warning).toBeUndefined();
  });
});
