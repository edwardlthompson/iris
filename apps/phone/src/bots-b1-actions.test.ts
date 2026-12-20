import { describe, expect, it } from "vitest";
import {
  extractTemplateVars,
  fillTemplateVars,
  firstUnseenIndex,
  formatBotThreadMarkdown,
  liveHtml,
  messageHtml,
  unseenDividerHtml,
} from "../www/bots-thread-html.js";

describe("B-004, B-005, B-008, B-003, B-007, B-018, B-063, B-029 bot thread actions", () => {
  const bot = { id: "b1", name: "Quick Chat" };

  it("B-004: renders thumbs up and down buttons with active aria-pressed state", () => {
    const html = messageHtml({ role: "bot", text: "Answer", vote: "up", ts: 2000 }, 1, bot);
    expect(html).toContain('data-bt="thumb" data-vote="up" data-idx="1" aria-pressed="true"');
    expect(html).toContain('data-bt="thumb" data-vote="down" data-idx="1" aria-pressed="false"');
  });

  it("B-005: renders Stop button inside live reply card", () => {
    const html = liveHtml(
      { phase: "writing", since: 1000, text: "Working", model: "haiku", thinking: "" },
      bot,
      3000,
    );
    expect(html).toContain('data-bt="stop"');
    expect(html).toContain("Stop</button>");
  });

  it("B-008: renders follow-up chips only when isLatestBot is true", () => {
    const older = messageHtml({ role: "bot", text: "Older", ok: true }, 1, bot, null, {
      isLatestBot: false,
    });
    const latest = messageHtml({ role: "bot", text: "Latest", ok: true }, 2, bot, null, {
      isLatestBot: true,
    });
    expect(older).not.toContain('data-bt="followup"');
    expect(latest).toContain('data-bt="followup"');
    expect(latest).toContain("Simplify");
    expect(latest).toContain("Deeper");
    expect(latest).toContain("Verify");
  });

  it("B-003 & B-007: renders retryModel on bot replies and editMsg on user messages", () => {
    const userHtml = messageHtml({ role: "user", text: "Hi", ts: 1000 }, 0, bot);
    const botHtml = messageHtml({ role: "bot", text: "Hello", ts: 2000 }, 1, bot);
    expect(userHtml).toContain('data-bt="editMsg"');
    expect(userHtml).not.toContain('data-bt="retryModel"');
    expect(botHtml).toContain('data-bt="retryModel"');
    expect(botHtml).not.toContain('data-bt="editMsg"');
  });

  it("B-018: formats whole bot thread as markdown", () => {
    const md = formatBotThreadMarkdown(bot, [
      { role: "user", text: "Question", ts: 1000 },
      { role: "bot", text: "Answer", model: "pool:venice/hy4", ts: 2000 },
    ]);
    expect(md).toContain("# Quick Chat");
    expect(md).toContain("## You");
    expect(md).toContain("Question");
    expect(md).toContain("## Quick Chat · venice/hy4");
    expect(md).toContain("Answer");
  });

  it("B-063: finds first unseen index after seenAt and renders divider", () => {
    const entries = [{ at: 100 }, { at: 200 }, { at: 300 }];
    expect(firstUnseenIndex(entries, 150)).toBe(1);
    expect(firstUnseenIndex(entries, 300)).toBe(-1);
    expect(unseenDividerHtml()).toContain('class="chatNewLine"');
    expect(unseenDividerHtml()).toContain("New since last read");
  });

  it("B-029: extracts and fills {{template}} variables", () => {
    expect(extractTemplateVars("Summarize {{topic}} for {{ audience }} on {{topic}}")).toEqual([
      "topic",
      "audience",
    ]);
    expect(
      fillTemplateVars("Summarize {{topic}} for {{ audience }}", { topic: "AI", audience: "devs" }),
    ).toBe("Summarize AI for devs");
  });

  it("B-044: renders search focus options in bot form", async () => {
    const { renderBotForm } = await import("../www/bots-tab-form.js");
    const html = renderBotForm(
      { isNew: true, bot: { name: "Test", searchFocus: "academic" } },
      [],
      [],
      [],
      [],
    );
    expect(html).toContain('id="btSearchFocus"');
    expect(html).toContain('<option value="academic" selected>');
  });

  it("B-020 & B-033: renders folder input and model picker, sorts pinned bots first", async () => {
    const { renderBotForm } = await import("../www/bots-tab-form.js");
    const { sortBotsList } = await import("../www/bots-usage.js");
    const html = renderBotForm(
      { isNew: false, bot: { name: "Test", folder: "Trading", model: "grok-4.7" } },
      [{ modelId: "grok-4.7", name: "Grok 4.7", archetype: "Balanced", score: 75 }],
      [],
      [],
      [],
    );
    expect(html).toContain('id="btFolder"');
    expect(html).toContain('value="Trading"');
    expect(html).toContain('id="btModel"');
    expect(html).toContain('value="grok-4.7" selected');
    const sorted = sortBotsList([
      { id: "a", name: "A", usage: { lastAt: 200 } },
      { id: "b", name: "B", pinned: true, usage: { lastAt: 100 } },
    ]);
    expect(sorted[0].id).toBe("b");
  });

  it("B-022: renders branchBot button on bot replies", () => {
    const botHtml = messageHtml({ role: "bot", text: "Hello", ts: 2000 }, 1, bot);
    expect(botHtml).toContain('data-bt="branchBot"');
  });

  it("B-001: renders live streaming bot reply with incremental markdown", async () => {
    const { liveHtml } = await import("../www/bots-thread-html.js");
    const html = liveHtml(
      { phase: "writing", text: "**Hello** `world`", since: 1000, model: "gpt-5.4" },
      bot,
      2500,
    );
    expect(html).toContain("<strong>Hello</strong>");
    expect(html).toContain("<code>world</code>");
  });

  it("B-006: renders exportReply button on bot replies", () => {
    const botHtml = messageHtml(
      { role: "bot", text: "| a | b |\n|---|---|\n| 1 | 2 |", ts: 2000 },
      1,
      bot,
    );
    expect(botHtml).toContain('data-bt="exportReply"');
  });

  it("B-057: sandboxes bot HTML blocks with script/iframe tags inside an iframe sandbox", async () => {
    const { renderRichBody } = await import("../www/bots-thread-html.js");
    const out = renderRichBody("<div>Hi<script>alert(1)</script></div>", false);
    expect(out).toContain('<iframe class="botHtmlSandbox" sandbox="allow-scripts"');
    expect(out).not.toContain("<script>alert(1)</script>");
  });

  it("B-040 & B-041: encodes/decodes bot share links and renders community bot gallery", async () => {
    const { encodeBotShareLink, decodeBotShareLink, renderBotGalleryHtml } =
      await import("../www/bots-tab-form.js");
    const url = encodeBotShareLink(
      {
        name: "Test Bot",
        systemPrompt: "Be crisp",
        mode: "chat",
        tier: "auto",
        searchFocus: "academic",
      },
      null,
      "https://iris.local/",
    );
    expect(url).toContain("https://iris.local/#bot=");
    const decoded = decodeBotShareLink(url);
    expect(decoded?.bot?.name).toBe("Test Bot");
    expect(decoded?.bot?.searchFocus).toBe("academic");
    const gal = renderBotGalleryHtml("Coding");
    expect(gal).toContain("PR &amp; Diff Reviewer");
    expect(gal).toContain('data-gal-add="gal-code-reviewer"');
  });

  it("B-047 & B-051: indexes & retrieves local bot KB vectors and enables analyst sandbox tools", async () => {
    const { ingestBotKb, queryBotKb, deleteBotKb } =
      await import("../../../packages/host/src/bot-kb.js");
    const { resolveBotProfileTools } = await import("../../../packages/host/src/bot-profiles.js");
    const kbId = "test-kb-unit";
    ingestBotKb(kbId, {
      title: "Pricing Spec",
      text: "Enterprise tier costs $49 per seat monthly with SSO.",
    });
    const hits = queryBotKb(kbId, "monthly seat pricing enterprise");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].title).toBe("Pricing Spec");
    for (const row of deleteBotKb(kbId, "")) {
      deleteBotKb(kbId, row.id);
    }
    const analyst = resolveBotProfileTools("analyst", true);
    expect(analyst.chatOnly).toBe(true);
    expect(analyst.omitTools).not.toContain("propose_command");
  });
});
