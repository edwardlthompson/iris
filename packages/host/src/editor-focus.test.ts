import { describe, expect, it } from "vitest";
import { editorFocusReply } from "./editor-focus.js";

describe("editor focus reply", () => {
  it("replies with the tabs and the name that was focused", async () => {
    const reply = await editorFocusReply("cursor", "a.ts", {
      focus: async () => true,
      list: async () => [{ name: "a.ts" }],
    });
    expect(reply).toEqual({ type: "editors", tabs: [{ name: "a.ts" }], focused: "a.ts" });
  });

  it("answers with an error instead of throwing when the window is closed", async () => {
    const reply = await editorFocusReply("antigravity", "a.ts", {
      focus: async () => {
        throw new Error("antigravity disabled: ide_closed");
      },
      list: async () => [],
    });
    expect(reply).toEqual({
      type: "error",
      reason: "editor_focus_failed",
      detail: "antigravity disabled: ide_closed",
    });
  });
});
