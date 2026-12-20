// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { fmtTime as hostFmtTime } from "../../../packages/host/src/unified-chat.js";
import { fmtTime as botFmtTime } from "../www/bots-tab-form.js";
import { formatTurnDateTime, itemMeta, parseLegacyHeader, renderChat } from "../www/chat-ui.js";

describe("prompt and turn date+time timestamps (#95)", () => {
  const sampleTs = Date.UTC(2026, 11, 20, 7, 23, 0); // Dec 20, 2026

  it("formats calendar date + clock time consistently across host, chat, and bots without middle-dot separators", () => {
    const h = hostFmtTime(sampleTs);
    const c = formatTurnDateTime(sampleTs);
    const b = botFmtTime(sampleTs);
    expect(h).toBe(c);
    expect(b).toBe(c);
    expect(c).toMatch(/2026/);
    expect(c).toMatch(/\b(?:Dec|Nov)\s+\d{1,2},\s*2026/);
    expect(c).toMatch(/\d{1,2}:\d{2}/);
    expect(c).not.toContain("·");
  });

  it("parses new date+time headers without splitting the date into model", () => {
    const stamp = formatTurnDateTime(sampleTs);
    const legacyFormatted = `[Venice Pool · qwen-3-6-plus · high · ${stamp}]\nShipped the fix.`;
    const parsed = parseLegacyHeader(legacyFormatted);
    expect(parsed.parts.at(-1)).toBe(stamp);

    const meta = itemMeta({ k: "assistant", t: legacyFormatted });
    expect(meta.program).toBe("Venice Pool");
    expect(meta.model).toBe("qwen-3-6-plus");
    expect(meta.effort).toBe("high");
    expect(meta.time).toBe(stamp);
    expect(meta.body).toBe("Shipped the fix.");
  });

  it("preserves historical time-only chat headers seamlessly", () => {
    const oldTurn = "[Claude Code · sonnet-5.5 · medium · 3:23 AM]\nLegacy turn.";
    const meta = itemMeta({ k: "assistant", t: oldTurn });
    expect(meta.program).toBe("Claude Code");
    expect(meta.model).toBe("sonnet-5.5");
    expect(meta.effort).toBe("medium");
    expect(meta.time).toBe("3:23 AM");
    expect(meta.body).toBe("Legacy turn.");
  });

  it("renders date+time stamps on both user prompts and assistant turns in renderChat", () => {
    const itemsEl = document.createElement("div");
    const emptyEl = document.createElement("div");
    renderChat(
      [
        { k: "human", program: "You", body: "Fix the bug", ts: sampleTs },
        {
          k: "assistant",
          program: "Venice Pool",
          model: "glm-5.3",
          body: "Fixed.",
          ts: sampleTs + 60_000,
        },
      ],
      itemsEl,
      emptyEl,
    );
    const times = [...itemsEl.querySelectorAll(".mTime")].map((n) => n.textContent || "");
    expect(times).toHaveLength(2);
    expect(times[0]).toContain("2026");
    expect(times[1]).toContain("2026");
  });
});
