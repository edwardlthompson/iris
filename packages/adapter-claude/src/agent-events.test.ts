import { describe, expect, it } from "vitest";
import { createAgentParser, describeTool, editEvents } from "./agent-events.js";

const line = (o: unknown) => JSON.stringify(o);
const clock = () => 1000;

describe("agent parser", () => {
  it("reports the model when the run starts", () => {
    const p = createAgentParser(clock);
    expect(p.line(line({ type: "system", subtype: "init", model: "claude-haiku-5-5" }))).toEqual([
      { kind: "start", model: "claude-haiku-5-5", at: 1000 },
    ]);
  });

  it("streams text and thinking as they are written", () => {
    const p = createAgentParser(clock);
    p.line(line({ type: "stream_event", event: { type: "message_start", message: { id: "m1" } } }));
    p.line(
      line({
        type: "stream_event",
        event: {
          type: "content_block_start",
          index: 0,
          content_block: { type: "thinking", thinking: "" },
        },
      }),
    );
    const think = p.line(
      line({
        type: "stream_event",
        event: {
          type: "content_block_delta",
          index: 0,
          delta: { type: "thinking_delta", thinking: "Check the diff" },
        },
      }),
    );
    expect(think).toEqual([
      { kind: "thought", part: "thinking", text: "Check the diff", at: 1000 },
    ]);
    p.line(
      line({
        type: "stream_event",
        event: { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
      }),
    );
    const say = p.line(
      line({
        type: "stream_event",
        event: {
          type: "content_block_delta",
          index: 1,
          delta: { type: "text_delta", text: "Fixing" },
        },
      }),
    );
    expect(say).toEqual([{ kind: "thought", part: "text", text: "Fixing", at: 1000 }]);
  });

  it("turns a streamed Edit into an edit event with its removed and added lines", () => {
    const p = createAgentParser(clock);
    p.line(line({ type: "stream_event", event: { type: "message_start", message: { id: "m2" } } }));
    p.line(
      line({
        type: "stream_event",
        event: {
          type: "content_block_start",
          index: 2,
          content_block: { type: "tool_use", id: "t1", name: "Edit", input: {} },
        },
      }),
    );
    p.line(
      line({
        type: "stream_event",
        event: {
          type: "content_block_delta",
          index: 2,
          delta: {
            type: "input_json_delta",
            partial_json: '{"file_path":"src/a.ts","old_string":"let a = 1",',
          },
        },
      }),
    );
    p.line(
      line({
        type: "stream_event",
        event: {
          type: "content_block_delta",
          index: 2,
          delta: {
            type: "input_json_delta",
            partial_json: '"new_string":"const a = 1\\nexport { a }"}',
          },
        },
      }),
    );
    const out = p.line(
      line({ type: "stream_event", event: { type: "content_block_stop", index: 2 } }),
    );
    expect(out).toEqual([
      {
        kind: "edit",
        id: "t1",
        file: "src/a.ts",
        mode: "rewrite",
        removed: ["let a = 1"],
        added: ["const a = 1", "export { a }"],
        at: 1000,
      },
    ]);
  });

  it("names a removal and a move from the shell command", () => {
    expect(describeTool("Bash", { command: "rm -rf build" })).toEqual({
      verb: "removing",
      target: "rm -rf build",
    });
    expect(describeTool("Bash", { command: "mv a.ts b.ts" })).toEqual({
      verb: "moving",
      target: "mv a.ts b.ts",
    });
    expect(describeTool("Bash", { command: "pnpm test" })).toEqual({
      verb: "running",
      target: "pnpm test",
    });
    expect(describeTool("Read", { file_path: "src/x.ts" })).toEqual({
      verb: "reading",
      target: "src/x.ts",
    });
  });

  it("shows a tool result, marking errors", () => {
    const p = createAgentParser(clock);
    const ok = p.line(
      line({
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: "t9", content: "done", is_error: false }],
        },
      }),
    );
    expect(ok).toEqual([{ kind: "result", id: "t9", ok: true, text: "done", at: 1000 }]);
    const bad = p.line(
      line({
        type: "user",
        message: {
          content: [
            {
              type: "tool_result",
              tool_use_id: "t10",
              content: [{ type: "text", text: "boom" }],
              is_error: true,
            },
          ],
        },
      }),
    );
    expect(bad).toEqual([{ kind: "result", id: "t10", ok: false, text: "boom", at: 1000 }]);
  });

  it("keeps the lines of a tool result, dropping blank ones and keeping long lines whole", () => {
    const p = createAgentParser(clock);
    const out = p.line(
      line({
        type: "user",
        message: {
          content: [
            {
              type: "tool_result",
              tool_use_id: "t11",
              content: `1  import a\r\n\r\n2  ${"x".repeat(300)}\n3  end`,
              is_error: false,
            },
          ],
        },
      }),
    );
    const ev = out[0] as { kind: string; text: string };
    expect(ev.kind).toBe("result");
    const lines = ev.text.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe("1  import a");
    expect(lines[1]).toBe(`2  ${"x".repeat(300)}`);
    expect(lines[2]).toBe("3  end");
  });

  it("keeps every line of a long tool result", () => {
    const p = createAgentParser(clock);
    const body = Array.from({ length: 100 }, (_, i) => `row ${i + 1}`).join("\n");
    const out = p.line(
      line({
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: "t12", content: body, is_error: false }],
        },
      }),
    );
    const ev = out[0] as { text: string };
    const lines = ev.text.split("\n");
    expect(lines).toHaveLength(100);
    expect(lines[99]).toBe("row 100");
  });

  it("does not repeat text it already streamed when the full message arrives", () => {
    const p = createAgentParser(clock);
    p.line(line({ type: "stream_event", event: { type: "message_start", message: { id: "m3" } } }));
    p.line(
      line({
        type: "stream_event",
        event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hi" } },
      }),
    );
    const final = p.line(
      line({ type: "assistant", message: { content: [{ type: "text", text: "Hi" }] } }),
    );
    expect(final).toEqual([]);
  });

  it("does not repeat a second block of a streamed message", () => {
    const p = createAgentParser(clock);
    p.line(line({ type: "stream_event", event: { type: "message_start", message: { id: "m4" } } }));
    p.line(
      line({
        type: "stream_event",
        event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hi" } },
      }),
    );
    expect(
      p.line(line({ type: "assistant", message: { content: [{ type: "text", text: "Hi" }] } })),
    ).toEqual([]);
    p.line(
      line({
        type: "stream_event",
        event: {
          type: "content_block_delta",
          index: 1,
          delta: { type: "text_delta", text: "There" },
        },
      }),
    );
    expect(
      p.line(line({ type: "assistant", message: { content: [{ type: "text", text: "There" }] } })),
    ).toEqual([]);
  });

  it("ends the turn with its stop reason", () => {
    const p = createAgentParser(clock);
    expect(p.line(line({ type: "result", subtype: "success", is_error: false }))).toEqual([
      { kind: "end", stopReason: "submitted", at: 1000 },
    ]);
    expect(p.line(line({ type: "result", subtype: "error_max_turns", is_error: true }))).toEqual([
      { kind: "end", stopReason: "error:error_max_turns", at: 1000 },
    ]);
  });

  it("carries the token usage of the run on its end", () => {
    const p = createAgentParser(clock);
    const usage = {
      input_tokens: 2,
      cache_creation_input_tokens: 100,
      cache_read_input_tokens: 900,
      output_tokens: 50,
    };
    expect(p.line(line({ type: "result", subtype: "success", is_error: false, usage }))).toEqual([
      {
        kind: "end",
        stopReason: "submitted",
        at: 1000,
        usage: { inputTokens: 1002, outputTokens: 50, cacheReadTokens: 900, cacheWriteTokens: 100 },
      },
    ]);
  });

  it("takes the usage from the assistant message when the result line has none", () => {
    const p = createAgentParser(clock);
    const usage = {
      input_tokens: 2,
      cache_creation_input_tokens: 100,
      cache_read_input_tokens: 50,
      output_tokens: 4,
    };
    p.line(
      line({
        type: "assistant",
        message: { id: "msg_1", usage, content: [{ type: "text", text: "pong" }] },
      }),
    );
    expect(p.line(line({ type: "result", subtype: "success", is_error: false }))).toEqual([
      {
        kind: "end",
        stopReason: "submitted",
        at: 1000,
        usage: { inputTokens: 152, outputTokens: 4, cacheReadTokens: 50, cacheWriteTokens: 100 },
      },
    ]);
  });

  it("counts a message once, though Claude Code sends one line per content block", () => {
    const p = createAgentParser(clock);
    const usage = {
      input_tokens: 2,
      cache_creation_input_tokens: 100,
      cache_read_input_tokens: 50,
      output_tokens: 4,
    };
    p.line(
      line({
        type: "assistant",
        message: { id: "msg_1", usage, content: [{ type: "thinking", thinking: "hm" }] },
      }),
    );
    p.line(
      line({
        type: "assistant",
        message: { id: "msg_1", usage, content: [{ type: "text", text: "pong" }] },
      }),
    );
    expect(p.line(line({ type: "result", subtype: "success", is_error: false }))[0]).toMatchObject({
      usage: { inputTokens: 152, outputTokens: 4 },
    });
  });

  it("adds up the messages of a turn that used a tool", () => {
    const p = createAgentParser(clock);
    p.line(
      line({
        type: "assistant",
        message: {
          id: "msg_1",
          usage: {
            input_tokens: 2,
            cache_creation_input_tokens: 100,
            cache_read_input_tokens: 50,
            output_tokens: 4,
          },
          content: [{ type: "text", text: "Checking." }],
        },
      }),
    );
    p.line(
      line({
        type: "assistant",
        message: {
          id: "msg_2",
          usage: {
            input_tokens: 1,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 20,
            output_tokens: 3,
          },
          content: [{ type: "text", text: "pong" }],
        },
      }),
    );
    expect(p.line(line({ type: "result", subtype: "success", is_error: false }))[0]).toMatchObject({
      usage: { inputTokens: 173, outputTokens: 7 },
    });
  });

  it("skips lines that are not JSON", () => {
    expect(createAgentParser(clock).line("warming up…")).toEqual([]);
  });

  it("keeps every line of a long edit, with nothing held back", () => {
    const many = Array.from({ length: 5000 }, (_, i) => `line ${i}`).join("\n");
    const [e] = editEvents("t2", "Write", { file_path: "big.txt", content: many }, 1000);
    expect(e).toMatchObject({ kind: "edit", mode: "create" });
    expect((e as { added: string[] }).added).toHaveLength(5000);
  });

  it("shows a long command in full", () => {
    const command = `echo ${"y".repeat(400)}`;
    expect(describeTool("Bash", { command })).toEqual({ verb: "running", target: command });
  });
});
