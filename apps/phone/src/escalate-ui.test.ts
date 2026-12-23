import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { escalateButtonHtml, escalatePayload, escalateTargetIndex } from "../www/escalate-ui.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const human = { k: "human", t: "Fix it" };
const agent = { k: "agent", t: "Done." };
const tool = { k: "tool", t: "ran tests" };

describe("escalate button", () => {
  it("sits under the last reply once the run has ended", () => {
    expect(escalateTargetIndex([human, agent], false)).toBe(1);
    expect(escalateTargetIndex([human, agent, tool, agent], false)).toBe(3);
  });
  it("is absent while a run is going, before any reply, or when the chat ends on the user's words", () => {
    expect(escalateTargetIndex([human, agent], true)).toBe(-1);
    expect(escalateTargetIndex([human], false)).toBe(-1);
    expect(escalateTargetIndex([human, agent, human], false)).toBe(-1);
    expect(escalateTargetIndex([], false)).toBe(-1);
  });
  it("is a labelled button with a data hook", () => {
    const html = escalateButtonHtml();
    expect(html).toContain("data-escalate");
    expect(html).toContain("Run on a stronger model");
  });
  it("sends an escalate prompt with no text of its own: the host holds the words", () => {
    expect(escalatePayload("balanced", "claude")).toEqual({
      type: "prompt",
      text: "",
      escalate: true,
      preset: "balanced",
      leg: "claude",
    });
  });
  it("is drawn in the turn options menu, wired in boot.js, and cached by the service worker", () => {
    // The reply area no longer draws it: the menu does, and boot.js runs it from the open sheet.
    expect(readFileSync(join(www, "chat-ui.js"), "utf8")).not.toContain("escalateButtonHtml");
    expect(readFileSync(join(www, "turn-options.js"), "utf8")).toContain("escalateButtonHtml()");
    expect(readFileSync(join(www, "boot.js"), "utf8")).toContain("#sheet [data-escalate]");
    expect(readFileSync(join(www, "boot.js"), "utf8")).toContain("escalatePayload");
    expect(readFileSync(join(www, "sw.js"), "utf8")).toContain("./escalate-ui.js");
  });
});
