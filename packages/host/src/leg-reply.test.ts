import { describe, expect, it } from "vitest";
import { legReplyEvent } from "./leg-reply.js";

describe("legReplyEvent", () => {
  it("carries the whole reply to the Live view, however long it is", () => {
    const text = "word ".repeat(2000);
    expect(legReplyEvent(text, 3)).toEqual({ kind: "thought", part: "text", text, at: 3 });
  });
});
