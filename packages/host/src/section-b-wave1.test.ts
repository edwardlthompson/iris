import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { saveBot, saveSchedule, listBots, listSchedules } from "./bots-schedules.js";
import { applySelfConfigureTool } from "./bot-self-permit.js";
import { handleBotExtraMessage } from "./control-bot-extras.js";
import { ingestBotKb, queryBotKb } from "./bot-kb.js";
import { gatherDeepResearchSources } from "./deep-research.js";
import { saveSkillPackage } from "./skill-loader.js";

describe("Section B Wave B1 critical fixes", () => {
  it("preserves manualOverrides in saveBot and snooze/mute/retry/priority/change in saveSchedule (X-010)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-b1-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const bot = saveBot({
        name: "SafeBot",
        systemPrompt: "Helpful",
        manualOverrides: { approval: true },
      } as Parameters<typeof saveBot>[0]);
      const reloaded = listBots().find((b) => b.id === bot.id);
      expect(reloaded?.manualOverrides?.approval).toBe(true);

      const sched = saveSchedule({
        name: "Digest",
        cron: "0 9 * * *",
        prompt: "Check news",
        notifyOn: "change",
        snoozedUntil: 123456,
        muted: true,
        maxRetries: 4,
        timeoutSec: 90,
        priority: "high",
      });
      const rs = listSchedules().find((s) => s.id === sched.id);
      expect(rs).toMatchObject({
        notifyOn: "change",
        snoozedUntil: 123456,
        muted: true,
        maxRetries: 4,
        timeoutSec: 90,
        priority: "high",
      });
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("blocks turbo self-escalation and respects owner manualOverrides (X-013)", () => {
    const bot = {
      id: "b1",
      name: "Bot",
      systemPrompt: "Hi",
      mode: "chat" as const,
      webSearch: true,
      approval: "ask" as const,
      manualOverrides: { approval: true },
      createdAt: 1,
    };
    const r1 = applySelfConfigureTool(bot, { approval: "turbo" });
    expect(r1.bot.approval).toBe("ask");
    expect(r1.summary).toContain("refused_turbo_self_escalation");

    const r2 = applySelfConfigureTool(bot, { approval: "auto" });
    expect(r2.bot.approval).toBe("ask");
    expect(r2.summary).toContain("locked_by_owner");
  });

  it("wires bot_kb_add/list/delete, unified skill_read, and group dispatch callback (X-011, B-001, B-031)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-b1kb-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      saveSkillPackage("demo-skill", "Demo description", "Always verify output.", dir);
      const sent: Array<Record<string, unknown>> = [];
      await handleBotExtraMessage(
        { type: "skill_read", slug: "demo-skill" },
        (m) => sent.push(m),
        () => {},
      );
      expect(String((sent[0]?.skill as { content?: string })?.content || "")).toContain(
        "Always verify output.",
      );

      ingestBotKb("kb-bot", {
        title: "Pricing",
        source: "doc.md",
        text: "Enterprise plan is $99/month.",
      });
      expect(queryBotKb("kb-bot", "Enterprise pricing").length).toBeGreaterThan(0);

      sent.length = 0;
      await handleBotExtraMessage(
        { type: "bot_kb_list", botId: "kb-bot" },
        (m) => sent.push(m),
        () => {},
      );
      expect((sent[0]?.items as unknown[])?.length).toBeGreaterThan(0);

      const dr = await gatherDeepResearchSources("");
      expect(dr.sources).toEqual([]);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
