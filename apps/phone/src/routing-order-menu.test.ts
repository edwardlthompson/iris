import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOURCE_ORDER,
  cleanSourceOrder,
  moveSource,
  reorderSourceDrop,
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
