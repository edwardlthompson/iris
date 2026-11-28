import { describe, expect, it } from "vitest";
import type { ChatItem } from "@iris/adapter-cursor";
import { splitTurns } from "./chat-turns.js";

const h = (t: string): ChatItem => ({ k: "human", t });
const a = (t: string): ChatItem => ({ k: "assistant", t });
const tool = (t: string): ChatItem => ({ k: "tool", t });

describe("splitTurns", () => {
  it("keeps prompts and each finished turn's last reply; tool steps go to the stream", () => {
    const items = [
      h("fix it"),
      tool("Read a.ts"),
      a("looking"),
      tool("Edit a.ts"),
      a("Fixed."),
      h("thanks"),
    ];
    const out = splitTurns(items, false);
    expect(out.chat.map((i) => i.t)).toEqual(["fix it", "Fixed.", "thanks"]);
    expect(out.stream).toEqual([]);
  });

  it("while busy, the open turn streams its steps and its reply stays out of chat", () => {
    const items = [h("refactor"), tool("Read b.ts"), a("I will edit it next"), tool("Edit b.ts")];
    const out = splitTurns(items, true);
    expect(out.chat.map((i) => i.t)).toEqual(["refactor"]);
    expect(out.stream.map((i) => i.t)).toEqual(["Read b.ts", "I will edit it next", "Edit b.ts"]);
  });

  it("an idle open turn shows its final reply in chat and not in the stream", () => {
    const items = [h("q"), tool("Grep"), a("Answer.")];
    const out = splitTurns(items, false);
    expect(out.chat.map((i) => i.t)).toEqual(["q", "Answer."]);
    expect(out.stream.map((i) => i.t)).toEqual(["Grep"]);
  });

  it("handles an empty transcript", () => {
    expect(splitTurns([], false)).toEqual({ chat: [], stream: [] });
  });
});
