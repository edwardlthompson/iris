import { describe, expect, it } from "vitest";
import { renderBotForm } from "../www/bots-tab-form.js";

function formFor(bot: Record<string, unknown>): string {
  return renderBotForm({ bot, sched: null, isNew: false }, []);
}

describe("bot form: Edit other repos", () => {
  it("shows the switch for a Repo Agent, and leaves it off for a bot saved before it existed", () => {
    const html = formFor({ id: "r1", name: "Coder", systemPrompt: "Fix.", mode: "repo" });
    expect(html).toContain('id="btEditOtherWrap"');
    expect(html).toContain('id="btEditOther"');
    expect(html).not.toContain('id="btEditOther" checked');
  });

  it("checks the switch when the bot may edit other repos", () => {
    const html = formFor({
      id: "r2",
      name: "Coder",
      systemPrompt: "Fix.",
      mode: "repo",
      editOtherRepos: true,
    });
    expect(html).toContain('id="btEditOther" checked');
  });

  it("hides the switch for a chat bot, which never edits", () => {
    const html = formFor({ id: "c1", name: "Helper", systemPrompt: "Help.", mode: "chat" });
    expect(html).toMatch(/id="btEditOtherWrap"[^>]* hidden/);
  });
});
