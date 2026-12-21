import { describe, expect, it } from "vitest";
import {
  computeFolderUnreadBadges,
  drainOfflineBotQueue,
  enqueueOfflineBotMessage,
  extractMentionInbox,
  loadBotDraft,
  saveBotDraft,
} from "../www/bot-sync-queue.js";
import { renderRoutineSuggestionCardsHtml } from "../www/bots-suggestion-cards.js";
import { mergeCommunityGalleryPacks, parseCommunityPackJson, renderBotGalleryHtml } from "../www/bots-tab-form.js";
import { renderHandoffBuilderHtml } from "../www/schedule-ops-ui.js";

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("Wave 3 phone UX (#120, #121, #123, #125)", () => {
  it("B-041 (#120): queues offline bot messages, drains them, tracks drafts, badges & @mentions", () => {
    const st = memStorage();
    enqueueOfflineBotMessage(st, { botId: "b1", text: "Hello offline" });
    enqueueOfflineBotMessage(st, { botId: "b2", text: "Second" });
    const sent: string[] = [];
    const n = drainOfflineBotQueue(st, (m) => {
      sent.push(m.text);
      return true;
    });
    expect(n).toBe(2);
    expect(sent).toEqual(["Hello offline", "Second"]);

    saveBotDraft(st, "b1", "WIP draft");
    expect(loadBotDraft(st, "b1")).toBe("WIP draft");

    expect(
      computeFolderUnreadBadges(
        [
          { id: "b1", folder: "Work" },
          { id: "b2", folder: "Work" },
          { id: "b3" },
        ],
        (b) => b.id !== "b2",
      ),
    ).toEqual({ Work: 1, General: 1 });

    expect(
      extractMentionInbox(
        [
          { text: "Hey @Alpha check this" },
          { text: "No mention here" },
        ],
        ["Alpha"],
      ),
    ).toHaveLength(1);
  });

  it("B-043 (#121), B-049 (#123), C-014 (#125): renders suggestion cards, imported gallery packs & handoff builder", () => {
    const sug = renderRoutineSuggestionCardsHtml([
      { botId: "b1", title: "Daily PR scan", cron: "0 8 * * *", prompt: "Check PRs" },
    ]);
    expect(sug).toContain("Daily PR scan");
    expect(sug).toContain("data-sug-add=\"0\"");

    const custom = parseCommunityPackJson(
      JSON.stringify({
        bots: [{ id: "c1", name: "Rust Tutor", category: "Community", rating: 4.9, version: "2.0.0" }],
      }),
    );
    expect(mergeCommunityGalleryPacks([], custom)).toHaveLength(1);
    const gal = renderBotGalleryHtml("All", custom);
    expect(gal).toContain("Rust Tutor");
    expect(gal).toContain("botGalImportBtn");

    const hf = renderHandoffBuilderHtml(
      [{ botId: "b1", op: "switch", condition: "ok", template: "{{prev.json.summary}}" }],
      [{ id: "b1", name: "Triage" }],
    );
    expect(hf).toContain("Multi-Bot Handoff Builder");
    expect(hf).toContain("{{prev.json.summary}}");
  });
});
