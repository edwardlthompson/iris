import { describe, expect, it } from "vitest";
import { CLI_REPLY_STYLE, withReplyStyle } from "./reply-style.js";

describe("command-line reply style", () => {
  it("keeps the user's prompt first and adds the style request after it", () => {
    const out = withReplyStyle("Explain the router");
    expect(out.startsWith("Explain the router\n\n")).toBe(true);
    expect(out.endsWith(CLI_REPLY_STYLE)).toBe(true);
  });

  it("asks for paragraphs, headings and bullet lists", () => {
    expect(CLI_REPLY_STYLE).toMatch(/blank lines/);
    expect(CLI_REPLY_STYLE).toMatch(/heading/);
    expect(CLI_REPLY_STYLE).toMatch(/bullet list/);
  });
});
