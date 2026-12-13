import { describe, expect, it } from "vitest";
import { renderBotForm, repoPickOptionsHtml } from "../www/bots-tab-form.js";

const formFor = (bot: Record<string, unknown>, repos: string[]) =>
  renderBotForm({ bot, sched: null, isNew: false }, [], [], [], repos);

describe("the bot form's repo picker", () => {
  it("offers the repo chosen in Iris first, then each local checkout", () => {
    const html = repoPickOptionsHtml(["Iris", "Argus Runner"], "");
    expect(html).toContain('<option value="" selected>The repo I chose in Iris</option>');
    expect(html).toContain('<option value="Iris">Iris</option>');
    expect(html).toContain('<option value="Argus Runner">Argus Runner</option>');
  });

  it("selects the pinned repo and keeps it even when it is no longer in the list", () => {
    const html = repoPickOptionsHtml(["Iris"], "Gone Repo");
    expect(html).toContain('<option value="Gone Repo" selected>Gone Repo</option>');
    expect(html).not.toContain('value="" selected');
  });

  it("escapes repo names so they cannot break the markup", () => {
    const html = repoPickOptionsHtml(['<img src=x onerror="1">'], "");
    expect(html).not.toContain("<img");
  });

  it("shows the repo select for a codebot, and never offers an all-repos scope", () => {
    const repoBot = formFor({ mode: "repo", repoScope: "locked", repoName: "Iris" }, ["Iris"]);
    expect(repoBot).toContain('id="btRepoWrap"');
    expect(repoBot).toContain('<option value="Iris" selected>Iris</option>');
    expect(repoBot).not.toContain('id="btScope"');
    const chatBot = formFor({ mode: "chat" }, ["Iris"]);
    expect(chatBot).toContain('id="btRepoWrap" hidden');
    expect(chatBot).not.toContain('id="btScope"');
  });
});
