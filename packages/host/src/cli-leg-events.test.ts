import { describe, expect, it } from "vitest";
import { eventsFromUpdate } from "./cli-leg-events.js";

describe("eventsFromUpdate", () => {
  it("shows thinking as it streams", () => {
    expect(
      eventsFromUpdate(
        { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Planning" } },
        5,
      ),
    ).toEqual([{ kind: "thought", part: "thinking", text: "Planning", at: 5 }]);
  });

  it("does not stream reply text, which is shown once at the end", () => {
    expect(
      eventsFromUpdate(
        { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hi" } },
        5,
      ),
    ).toEqual([]);
  });

  it("names each tool call by what it does", () => {
    expect(
      eventsFromUpdate(
        { sessionUpdate: "tool_call", toolCallId: "t1", title: "npm test", kind: "execute" },
        7,
      ),
    ).toEqual([
      { kind: "tool", id: "t1", name: "npm test", verb: "running", target: "npm test", at: 7 },
    ]);
    expect(
      eventsFromUpdate(
        { sessionUpdate: "tool_call", toolCallId: "t2", title: "README.md", kind: "read" },
        7,
      )[0],
    ).toMatchObject({ verb: "reading" });
    expect(
      eventsFromUpdate({ sessionUpdate: "tool_call", toolCallId: "t3", title: "x" }, 7)[0],
    ).toMatchObject({ verb: "using" });
  });

  it("reports a finished tool call as a result, with success or failure", () => {
    expect(
      eventsFromUpdate(
        { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" },
        9,
      ),
    ).toEqual([{ kind: "result", id: "t1", ok: true, text: "", at: 9 }]);
    expect(
      eventsFromUpdate(
        { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "failed" },
        9,
      )[0],
    ).toMatchObject({ kind: "result", ok: false });
    expect(
      eventsFromUpdate(
        { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "in_progress" },
        9,
      ),
    ).toEqual([]);
  });

  it("keeps a long tool title whole", () => {
    const title = `npm run build -- ${"--flag ".repeat(60)}`.trimEnd();
    const [ev] = eventsFromUpdate(
      { sessionUpdate: "tool_call", toolCallId: "t4", title, kind: "execute" },
      7,
    );
    expect(ev).toMatchObject({ kind: "tool", target: title });
  });

  it("surfaces Antigravity autoReview approval and escalation reasons", () => {
    const [ev] = eventsFromUpdate(
      {
        sessionUpdate: "tool_call",
        toolCallId: "t5",
        title: "edit_file",
        kind: "edit",
        autoReview: { decision: "escalated", reason: "Touches auth config" },
      },
      12,
    );
    expect(ev).toMatchObject({
      kind: "tool",
      target: "edit_file · Escalated: Touches auth config",
    });
  });

  it("ignores updates it does not show", () => {
    expect(eventsFromUpdate({ sessionUpdate: "usage_update", used: 1, size: 2 }, 1)).toEqual([]);
  });
});
