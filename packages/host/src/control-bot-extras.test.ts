import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handleBotExtraMessage } from "./control-bot-extras.js";
import { saveBot } from "./bots-schedules.js";

describe("control-bot-extras WS routes", () => {
  it("handles secrets, skills, pages, primary bot, groups, and connectors", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-ws-extra-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const replies: Array<Record<string, unknown>> = [];
      const broadcasts: Array<Record<string, unknown>> = [];
      const send = (m: Record<string, unknown>) => replies.push(m);
      const bcast = (m: Record<string, unknown>) => broadcasts.push(m);

      const bot = saveBot({ name: "Worker", systemPrompt: "Help" });
      expect(
        await handleBotExtraMessage(
          {
            type: "bot_secret_save",
            botId: bot.id,
            origin: "https://github.com",
            fields: { token: "ghp_secret" },
          },
          send,
          bcast,
        ),
      ).toBe(true);
      expect(JSON.stringify(replies.at(-1))).not.toContain("ghp_secret");

      await handleBotExtraMessage(
        { type: "skill_save", slug: "audit", content: "# Audit\nVerify." },
        send,
        bcast,
      );
      expect((replies.at(-1)?.items as Array<{ slug: string }>)[0]?.slug).toBe("audit");

      await handleBotExtraMessage(
        { type: "bot_page_write", slug: "notes", content: "# Notes\nHello" },
        send,
        bcast,
      );
      expect((replies.at(-1)?.page as { title: string }).title).toBe("Notes");

      await handleBotExtraMessage({ type: "bot_set_primary", botId: bot.id }, send, bcast);
      expect((broadcasts.at(-1)?.bots as Array<{ primary?: boolean }>)[0]?.primary).toBe(true);

      await handleBotExtraMessage({ type: "connectors_list" }, send, bcast);
      expect((replies.at(-1)?.connectors as unknown[]).length).toBe(6);

      expect(await handleBotExtraMessage({ type: "unknown_type" }, send, bcast)).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
