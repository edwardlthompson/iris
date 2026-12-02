import { describe, expect, it } from "vitest";
import { turnNoticeBody } from "../www/notify-text.js";

describe("turn notice body", () => {
  it("uses the model name and never the reply text", () => {
    const body = turnNoticeBody({ model: "Claude Code", text: "secret reply" }, "Claude");
    expect(body).toBe("Claude Code replied");
    expect(body).not.toContain("secret reply");
  });

  it("falls back to the leg label when no model is named", () => {
    expect(turnNoticeBody({ text: "private" }, "Grok Build")).toBe("Grok Build replied");
  });

  it("uses the generic label when neither is known", () => {
    expect(turnNoticeBody({}, undefined)).toBe("Iris replied");
  });
});
