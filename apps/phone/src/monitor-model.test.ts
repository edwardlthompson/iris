import { describe, expect, it } from "vitest";
import { monitorNotice, subagentNotice } from "../www/monitor-model.js";

describe("background subagent notices on the phone (A-043)", () => {
  it("says which worker finished, by its id and role", () => {
    expect(
      subagentNotice({ type: "subagent_done", id: "bg-3", role: "explore", status: "done" }),
    ).toEqual({
      title: "Iris subagent",
      body: "explore (bg-3) finished.",
    });
  });

  it("says a worker failed, and cleans the role text", () => {
    const notice = subagentNotice({
      type: "subagent_done",
      id: "bg-4",
      role: "plan\u0007\n<b>x</b>",
      status: "error",
    });
    expect(notice?.body).toBe("plan  <b>x</b> (bg-4) failed.");
  });

  it("returns nothing for a message it does not know, or an id that is not one", () => {
    expect(subagentNotice({ type: "tool_approval", id: "bg-1" })).toBeNull();
    expect(subagentNotice({ type: "subagent_done", id: "", role: "x", status: "done" })).toBeNull();
    expect(subagentNotice(null)).toBeNull();
  });
});

describe("shell monitor notices on the phone (A-029)", () => {
  it("words a matching line as a notice that names the session and the line", () => {
    expect(
      monitorNotice({ kind: "match", sessionId: "ab12cd34", text: "done", line: "deploy done" }),
    ).toEqual({
      title: "Iris monitor",
      body: 'Shell ab12cd34: "deploy done"',
    });
  });

  it("removes control characters from a line and keeps the notice short", () => {
    const line = `bad\u0007line\r${"x".repeat(300)}`;
    const notice = monitorNotice({ kind: "match", sessionId: "ab12", text: "x", line });
    // eslint-disable-next-line no-control-regex
    expect(notice?.body).not.toMatch(/[\u0000-\u001f\u007f]/);
    expect(notice?.body.length).toBeLessThan(170);
  });

  it("words the end of a session by its exit code", () => {
    expect(monitorNotice({ kind: "exit", sessionId: "ab12", exitCode: 0 })?.body).toBe(
      "Shell ab12 finished (exit 0).",
    );
    expect(monitorNotice({ kind: "exit", sessionId: "ab12", exitCode: 3 })?.body).toBe(
      "Shell ab12 exited with code 3.",
    );
  });

  it("returns nothing for a message it does not know, or one with no session", () => {
    expect(monitorNotice({ kind: "other", sessionId: "ab12" })).toBeNull();
    expect(monitorNotice({ kind: "match", line: "x" })).toBeNull();
    expect(monitorNotice(null)).toBeNull();
  });
});
