import { describe, expect, it } from "vitest";
import {
  elideOldToolResults,
  messageChars,
  upsertPinnedWorkingState,
  type CompactableMessage,
} from "./pool-compact.js";

/** A tool result that is big in the middle and marked at both ends. */
const result = (tag: string, size = 6000) => `${tag}-START\n${"x".repeat(size)}\n${tag}-END`;

/** System prompt, the task, then one assistant call and one tool result for each entry of `results`. */
function loop(results: string[]): CompactableMessage[] {
  const msgs: CompactableMessage[] = [
    { role: "system", content: "sys" },
    { role: "user", content: "task" },
  ];
  results.forEach((content, i) => {
    msgs.push({
      role: "assistant",
      tool_calls: [{ id: `c${i}`, function: { name: "read_file", arguments: '{"path":"a.ts"}' } }],
    });
    msgs.push({ role: "tool", tool_call_id: `c${i}`, content });
  });
  return msgs;
}

const tools = (msgs: CompactableMessage[]) => msgs.filter((m) => m.role === "tool");

describe("messageChars", () => {
  it("counts text, structured content and the arguments of tool calls", () => {
    const msgs: CompactableMessage[] = [
      { role: "user", content: "abcd" },
      { role: "user", content: [{ type: "text", text: "hello" }] },
      {
        role: "assistant",
        tool_calls: [{ id: "c", function: { name: "f", arguments: "12345678" } }],
      },
    ];
    const total = messageChars(msgs);
    expect(total).toBeGreaterThan(4 + 8);
    expect(messageChars([])).toBe(0);
  });
});

describe("elideOldToolResults", () => {
  it("leaves a conversation that is under the limit alone", () => {
    const msgs = loop([result("a"), result("b")]);
    const before = JSON.stringify(msgs);
    expect(elideOldToolResults(msgs, { triggerChars: 100_000, targetChars: 50_000 })).toBe(0);
    expect(JSON.stringify(msgs)).toBe(before);
  });

  it("shortens the oldest results first and keeps the newest in full", () => {
    const msgs = loop([
      result("c0"),
      result("c1"),
      result("c2"),
      result("c3"),
      result("c4"),
      result("c5"),
    ]);
    const changed = elideOldToolResults(msgs, {
      triggerChars: 20_000,
      targetChars: 12_000,
      keepRecent: 2,
    });
    expect(changed).toBeGreaterThan(0);
    const t = tools(msgs);
    expect(String(t[0]!.content)).toContain("left out");
    expect(String(t[4]!.content)).toBe(result("c4"));
    expect(String(t[5]!.content)).toBe(result("c5"));
  });

  it("keeps the start and the end of what it shortens", () => {
    const msgs = loop([result("old"), result("mid"), result("new")]);
    elideOldToolResults(msgs, { triggerChars: 5_000, targetChars: 2_000, keepRecent: 1 });
    const first = String(tools(msgs)[0]!.content);
    expect(first).toContain("old-START");
    expect(first).toContain("old-END");
    expect(first.length).toBeLessThan(1_500);
  });

  it("stops once the conversation is back under the target", () => {
    const msgs = loop([result("a"), result("b"), result("c"), result("d"), result("e")]);
    // Each result is about 6,000 characters, so the whole is about 30,500. Cutting two to about 1,100 each leaves
    // about 20,800, which is under this target, so the third is left whole.
    const changed = elideOldToolResults(msgs, {
      triggerChars: 25_000,
      targetChars: 21_000,
      keepRecent: 1,
    });
    expect(changed).toBe(2);
    expect(String(tools(msgs)[2]!.content)).toBe(result("c"));
  });

  it("leaves system, user and assistant messages and the call ids untouched", () => {
    const msgs = loop([result("a"), result("b"), result("c")]);
    const others = msgs.filter((m) => m.role !== "tool").map((m) => JSON.stringify(m));
    elideOldToolResults(msgs, { triggerChars: 1_000, targetChars: 500, keepRecent: 1 });
    expect(msgs.filter((m) => m.role !== "tool").map((m) => JSON.stringify(m))).toEqual(others);
    expect(tools(msgs).map((m) => m.tool_call_id)).toEqual(["c0", "c1", "c2"]);
  });

  it("does not shorten a result that is already small", () => {
    const msgs = loop(["tiny", result("big"), result("new")]);
    elideOldToolResults(msgs, { triggerChars: 1_000, targetChars: 500, keepRecent: 1 });
    expect(String(tools(msgs)[0]!.content)).toBe("tiny");
  });

  it("is steady: a second pass over the same conversation changes nothing", () => {
    const msgs = loop([result("a"), result("b"), result("c"), result("d")]);
    elideOldToolResults(msgs, { triggerChars: 1_000, targetChars: 500, keepRecent: 1 });
    const once = JSON.stringify(msgs);
    expect(
      elideOldToolResults(msgs, { triggerChars: 1_000, targetChars: 500, keepRecent: 1 }),
    ).toBe(0);
    expect(JSON.stringify(msgs)).toBe(once);
  });

  it("upserts a single pinned <working_state> block without stacking duplicates", () => {
    const msgs = loop([result("a"), result("b")]);
    expect(
      upsertPinnedWorkingState(msgs, "<working_state>\nModified: none yet\n</working_state>"),
    ).toBe(true);
    expect(msgs[2]?.role).toBe("user");
    expect(String(msgs[2]?.content)).toContain("Modified: none yet");
    const lenAfterFirst = msgs.length;

    expect(
      upsertPinnedWorkingState(msgs, "<working_state>\nModified (1): a.kt\n</working_state>"),
    ).toBe(true);
    expect(msgs.length).toBe(lenAfterFirst);
    expect(String(msgs[2]?.content)).toContain("Modified (1): a.kt");
    expect(String(msgs[2]?.content)).not.toContain("Modified: none yet");
  });
});
