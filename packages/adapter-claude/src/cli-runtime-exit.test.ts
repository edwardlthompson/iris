import { describe, expect, it } from "vitest";
import { markExitOneFailure } from "./cli-runtime.js";
import type { ClaudeMessage } from "./runtime.js";

const finished: ClaudeMessage[] = [
  { type: "assistant", text: "I could not run the skill." },
  { type: "result", stopReason: "submitted" },
];

describe("markExitOneFailure", () => {
  it("marks a success result as an error when claude -p exits 1", () => {
    const out = markExitOneFailure(finished, 1, false);
    expect(out.at(-1)).toEqual({ type: "result", stopReason: "error:exit-1" });
  });

  it("leaves the messages alone when claude -p exits 0", () => {
    expect(markExitOneFailure(finished, 0, false)).toEqual(finished);
  });

  it("leaves the messages alone when the run was stopped on purpose for a steer", () => {
    expect(markExitOneFailure(finished, 1, true)).toEqual(finished);
  });

  it("keeps an error result's own reason when it already failed", () => {
    const failed: ClaudeMessage[] = [{ type: "result", stopReason: "error:max_turns" }];
    expect(markExitOneFailure(failed, 1, false)).toEqual(failed);
  });

  it("does not touch the text or tool messages", () => {
    const out = markExitOneFailure(finished, 1, false);
    expect(out[0]).toEqual(finished[0]);
  });
});
