import { describe, expect, it } from "vitest";
import { messageHtml, precedingUserPrompt } from "../www/bots-thread-html.js";

describe("B-002 regenerate bot reply", () => {
  const bot = { id: "b1", name: "News Bot" };

  it("renders a regenerate button on bot replies and not on user messages", () => {
    const userHtml = messageHtml({ role: "user", text: "Hi", ts: 1000 }, 0, bot);
    const botHtml = messageHtml({ role: "bot", text: "Hello", ts: 2000 }, 1, bot);
    expect(userHtml).not.toContain('data-bt="regen"');
    expect(botHtml).toContain('data-bt="regen"');
    expect(botHtml).toContain('data-idx="1"');
  });

  it("finds the nearest preceding user prompt and strips attachment count notes", () => {
    const entries = [
      { role: "user", text: "First prompt" },
      { role: "bot", text: "First answer" },
      { role: "user", text: "Second prompt\n[2 images attached]" },
      { role: "peer", text: "Peer note" },
      { role: "bot", text: "Second answer" },
    ];
    expect(precedingUserPrompt(entries, 4)).toBe("Second prompt");
    expect(precedingUserPrompt(entries, 1)).toBe("First prompt");
    expect(precedingUserPrompt(entries, 0)).toBe("");
  });
});
