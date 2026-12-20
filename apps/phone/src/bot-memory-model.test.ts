import { describe, expect, it } from "vitest";
import {
  botMemoryChooserHtml,
  botMemoryDeleteMessage,
  botMemoryListMessage,
  botMemorySheetHtml,
} from "../www/bot-memory-model.js";

describe("the phone's bot memory viewer (A-065)", () => {
  it("asks for a bot's memory only with a bot id that is safe to send", () => {
    expect(botMemoryListMessage("bot-1")).toEqual({ type: "bot_memory_list", botId: "bot-1" });
    expect(botMemoryListMessage("../secrets")).toBeNull();
    expect(botMemoryListMessage("")).toBeNull();
    expect(botMemoryListMessage(undefined)).toBeNull();
  });

  it("deletes one line by its index, and refuses an index that is not a whole number from zero", () => {
    expect(botMemoryDeleteMessage("bot-1", 2)).toEqual({
      type: "bot_memory_delete",
      botId: "bot-1",
      index: 2,
    });
    expect(botMemoryDeleteMessage("bot-1", -1)).toBeNull();
    expect(botMemoryDeleteMessage("bot-1", 1.5)).toBeNull();
    expect(botMemoryDeleteMessage("bad id!", 0)).toBeNull();
  });

  it("lists the bots to choose from, with names escaped, and leaves out a bot with an unsafe id", () => {
    const html = botMemoryChooserHtml([
      { id: "bot-1", name: "Iris <b>one</b>" },
      { id: "../evil", name: "skip me" },
    ]);
    expect(html).toContain('data-bm-bot="bot-1"');
    expect(html).toContain("Iris &lt;b&gt;one&lt;/b&gt;");
    expect(html).not.toContain("skip me");
    expect(botMemoryChooserHtml([])).toContain("No bots yet.");
  });

  it("shows each memory line with a Delete control carrying the line's own index", () => {
    const html = botMemorySheetHtml({
      botId: "bot-1",
      botName: "Iris",
      lines: ["likes short answers", "uses <script>", "works in Python"],
    });
    expect(html).toContain("<h3>Memory: Iris</h3>");
    expect(html).toContain('data-bm-del="0"');
    expect(html).toContain('data-bm-del="1"');
    expect(html).toContain('data-bm-del="2"');
    expect(html).toContain("uses &lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("keeps each index even when a line holds a control character", () => {
    const html = botMemorySheetHtml({ botId: "bot-1", lines: ["first", "\u0007", "third"] });
    expect(html).toContain('data-bm-del="2"');
    expect(html).toContain("third");
  });

  it("says so when the bot has no memory", () => {
    expect(botMemorySheetHtml({ botId: "bot-1", lines: [] })).toContain(
      "No memory saved for this bot yet.",
    );
  });
});
