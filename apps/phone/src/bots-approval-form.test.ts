import { describe, expect, it } from "vitest";
import { APPROVAL_OPTIONS, REPLY_TIER_OPTIONS, renderBotForm } from "../www/bots-tab-form.js";

function formFor(bot: Record<string, unknown>): string {
  return renderBotForm({ bot, sched: null, isNew: false }, []);
}

describe("bot form approval level and reply tier", () => {
  it("offers the four approval levels, and selects the bot's own", () => {
    const html = formFor({
      id: "b1",
      name: "Helper",
      systemPrompt: "Be brief.",
      mode: "chat",
      approval: "auto",
    });
    expect(html).toContain('id="btApproval"');
    for (const o of APPROVAL_OPTIONS) expect(html).toContain(`value="${o.value}"`);
    expect(html).toContain('value="auto" selected');
  });

  it("shows a bot saved before these settings existed at Ask and Balanced", () => {
    const html = formFor({ id: "b2", name: "Old", systemPrompt: "Be brief.", mode: "repo" });
    expect(html).toContain('value="ask" selected');
    expect(html).toContain('value="balanced" selected');
  });

  it("offers the three reply tiers, and selects the bot's own", () => {
    const html = formFor({
      id: "b3",
      name: "Deep",
      systemPrompt: "Be brief.",
      mode: "chat",
      replyTier: "expensive",
    });
    expect(html).toContain('id="btTier"');
    for (const o of REPLY_TIER_OPTIONS) expect(html).toContain(`value="${o.value}"`);
    expect(html).toContain('value="expensive" selected');
  });

  it("offers web search on and off, and selects the bot's own", () => {
    const off = formFor({
      id: "b4",
      name: "Quiet",
      systemPrompt: "Be brief.",
      mode: "chat",
      webSearch: false,
    });
    expect(off).toContain('id="btWeb"');
    expect(off).toContain('value="off" selected');
    const on = formFor({ id: "b5", name: "Open", systemPrompt: "Be brief.", mode: "chat" });
    expect(on).toContain('value="on" selected');
  });
});
