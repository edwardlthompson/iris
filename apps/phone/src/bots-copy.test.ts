import { describe, expect, it } from "vitest";
import { messageHtml } from "../www/bots-thread-html.js";

describe("B-017 copy bot reply", () => {
  const bot = { id: "b1", name: "News Bot" };

  it("renders a copy button and data-idx on bot replies", () => {
    const botHtml = messageHtml({ role: "bot", text: "Copied answer", ts: 2000 }, 3, bot);
    expect(botHtml).toContain('class="botMsg bot" data-idx="3"');
    expect(botHtml).toContain('data-bt="copy"');
    expect(botHtml).toContain('aria-label="Copy reply"');
  });

  it("keeps data-idx on user messages for long-press copy without an action bar", () => {
    const userHtml = messageHtml({ role: "user", text: "Question", ts: 1000 }, 0, bot);
    expect(userHtml).toContain('class="botMsg user" data-idx="0"');
    expect(userHtml).not.toContain('data-bt="copy"');
  });
});
