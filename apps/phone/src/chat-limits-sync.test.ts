import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyChatLimitsDom,
  CHAT_TURN_CAP_KEY,
  DEFAULT_PER_TURN_BUDGET,
  DEFAULT_TURN_CAP,
  normalizeChatTurnCap,
  normalizePerTurnBudget,
  PER_TURN_BUDGET_KEY,
} from "../www/chat-limits-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const boot = readFileSync(join(www, "boot.js"), "utf8");

describe("chat turn cap and per-turn budget cross-device sync", () => {
  it("normalizes turn cap values to stepped integers within [5, 200] and defaults per-turn budget to off", () => {
    expect(DEFAULT_TURN_CAP).toBe("40");
    expect(DEFAULT_PER_TURN_BUDGET).toBe("0");
    expect(normalizeChatTurnCap("20")).toBe("20");
    expect(normalizeChatTurnCap("23")).toBe("25");
    expect(normalizeChatTurnCap("1")).toBe("5");
    expect(normalizeChatTurnCap("150")).toBe("150");
    expect(normalizeChatTurnCap("250")).toBe("200");
    expect(normalizeChatTurnCap("")).toBeNull();
    expect(normalizeChatTurnCap("abc")).toBeNull();
    expect(normalizeChatTurnCap(null)).toBeNull();
  });

  it("normalizes per-turn budget values to valid select options", () => {
    expect(normalizePerTurnBudget("0")).toBe("0");
    expect(normalizePerTurnBudget("0.00")).toBe("0");
    expect(normalizePerTurnBudget("5")).toBe("5.00");
    expect(normalizePerTurnBudget("2.00")).toBe("2.00");
    expect(normalizePerTurnBudget("0.25")).toBe("0.25");
    expect(normalizePerTurnBudget("10.00")).toBe("10.00");
    expect(normalizePerTurnBudget("7.50")).toBeNull();
    expect(normalizePerTurnBudget("-1")).toBeNull();
    expect(normalizePerTurnBudget("nope")).toBeNull();
  });

  it("updates slider, label, and select elements safely when present", () => {
    const slider = { value: "20" };
    const label = { textContent: "20 turns" };
    const select = { value: "5.00" };
    const map: Record<string, unknown> = {
      turnCapSlider: slider,
      turnCapValue: label,
      perTurnBudgetSelect: select,
    };
    const doc = { getElementById: (id: string) => map[id] ?? null };

    applyChatLimitsDom(doc, { turnCap: "45", perTurnBudget: "1.00" });
    expect(slider.value).toBe("45");
    expect(label.textContent).toBe("45 turns");
    expect(select.value).toBe("1.00");

    // Partial update leaves untouched controls alone, and missing nodes never throw.
    applyChatLimitsDom(doc, { turnCap: "60" });
    expect(slider.value).toBe("60");
    expect(select.value).toBe("1.00");
    expect(() =>
      applyChatLimitsDom({ getElementById: () => null }, { turnCap: "30" }),
    ).not.toThrow();
  });

  it("wires both keys into SYNCED_UI_KEYS, remote apply, and change persistence", () => {
    expect(CHAT_TURN_CAP_KEY).toBe("iris.chatTurnCap");
    expect(PER_TURN_BUDGET_KEY).toBe("iris.perTurnBudget");
    const syncedBlock = /const SYNCED_UI_KEYS = new Set\(\[([\s\S]*?)\]\);/.exec(boot)?.[1] ?? "";
    expect(syncedBlock).toContain("CHAT_TURN_CAP_KEY");
    expect(syncedBlock).toContain("PER_TURN_BUDGET_KEY");
    expect(boot).toContain(
      "applyChatLimitsDom(document, { turnCap: nextTurnCap, perTurnBudget: nextBudget });",
    );
    expect(boot).toMatch(
      /turnCapSlider\?\.addEventListener\("change"[\s\S]*?localStorage\.setItem\(CHAT_TURN_CAP_KEY, val\)/,
    );
    expect(boot).toMatch(
      /perTurnBudgetSelect\?\.addEventListener\("change"[\s\S]*?localStorage\.setItem\(PER_TURN_BUDGET_KEY, val\)/,
    );
  });
});
