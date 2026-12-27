import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOURCE_ORDER,
  cleanSourceOrder,
  firstChoicesByTier,
  firstChoicesHtml,
  isSourceOrderDragging,
  moveSource,
  reorderSourceDrop,
  setSourceOrderDragging,
  sourceOrderListHtml,
} from "../www/routing-source-order-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const toolsUi = readFileSync(join(www, "tools-ui.js"), "utf8");

describe("Routing menu source order list (S90-07)", () => {
  it("renders 44px Move up/down buttons, disables first up and last down, and includes Reset", () => {
    const html = sourceOrderListHtml(DEFAULT_SOURCE_ORDER);
    expect(html).toContain('aria-label="Move Claude Code up"');
    expect(html).toContain('min-width:44px;min-height:44px" disabled');
    expect(html).toContain('aria-label="Move Local (Ollama) down"');
    expect(html).toContain('data-src-reset="1"');
    expect(html.match(/<li /g)?.length).toBe(DEFAULT_SOURCE_ORDER.length);
  });

  it("moves sources cleanly and persists changes via saveLegOrderLocal/onOrder in tools-ui.js", () => {
    const moved = moveSource(DEFAULT_SOURCE_ORDER, "pool", -1);
    expect(moved.indexOf("pool")).toBe(DEFAULT_SOURCE_ORDER.indexOf("pool") - 1);
    expect(moveSource(DEFAULT_SOURCE_ORDER, "leg:claude", -1)).toEqual([...DEFAULT_SOURCE_ORDER]);
    expect(moveSource(DEFAULT_SOURCE_ORDER, "leg:ollama", 1)).toEqual([...DEFAULT_SOURCE_ORDER]);
    expect(cleanSourceOrder(["vendor:google", "unknown", "vendor:google"])).toEqual([
      "vendor:google",
    ]);
    expect(reorderSourceDrop(["vendor:google", "leg:claude", "pool"], "pool", "vendor:google")).toEqual([
      "pool",
      "vendor:google",
      "leg:claude",
    ]);
    expect(toolsUi).toContain("saveLegOrderLocal(order);");
    expect(toolsUi).toContain("onOrder?.(order);");
  });
});

describe("First choice per enabled tier preview (S90-08)", () => {
  it("renders one line per enabled tier naming the model the order would pick first", () => {
    const models = [
      { id: "pool:venice/gemini-2.5-flash-lite", leg: "pool", label: "Gemini 2.5 Flash Lite", level: "savings", score: 32, remainingPct: 100 },
      { id: "claude:haiku-5.5", leg: "claude", label: "Claude Haiku 5.5", level: "savings", score: 55, remainingPct: 100 },
      { id: "ollama:qwen", leg: "ollama", label: "Local Qwen", level: "free", score: 40, remainingPct: 100 },
    ];
    const order = ["vendor:google", "leg:claude", "pool", "leg:ollama"];
    const disabled = ["balanced", "expensive"];
    const rows = firstChoicesByTier(order, disabled, models);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.tier === "free")?.model?.id).toBe("ollama:qwen");
    expect(rows.find((r) => r.tier === "savings")?.model?.id).toBe("pool:venice/gemini-2.5-flash-lite");

    const html = firstChoicesHtml(order, disabled, models);
    expect(html.match(/data-src-preview=/g)?.length).toBe(2);
    expect(html).toContain("Gemini 2.5 Flash Lite");
    expect(html).toContain("Local Qwen");
  });
});

describe("Drag with repaint suppression (S90-09)", () => {
  it("shares the dragging flag between tools-ui and ladder-plan-view and computes drop order cleanly", () => {
    const ladderView = readFileSync(join(www, "ladder-plan-view.js"), "utf8");
    expect(ladderView).toContain("if (isSourceOrderDragging())");
    setSourceOrderDragging(true);
    expect(isSourceOrderDragging()).toBe(true);
    setSourceOrderDragging(false);
    expect(isSourceOrderDragging()).toBe(false);
    expect(toolsUi).toContain("setSourceOrderDragging(Boolean(draggedId))");
    expect(toolsUi).toContain("reorderSourceDrop(order, fromId, targetId)");
    expect(reorderSourceDrop(["leg:claude", "vendor:google", "pool"], "pool", "leg:claude")).toEqual([
      "pool",
      "leg:claude",
      "vendor:google",
    ]);
  });
});
