import { describe, expect, it } from "vitest";
import {
  clampPaneWidth,
  dragWidth,
  FILES_WIDTH,
  FILES_WIDTH_KEY,
  normalizeRailTab,
  RAIL_TABS,
  RAIL_WIDTH,
  RAIL_WIDTH_KEY,
  railTabForBot,
  readPaneWidth,
  savePaneWidth,
} from "../www/bots-layout-model.js";
import { botTierChecklistHtml, botTierRowsHtml } from "../www/bots-tier-checklist.js";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      data.set(k, String(v));
    },
  };
}

describe("bots layout model", () => {
  it("has a Chat tab and a Schedule tab, in that order", () => {
    expect(RAIL_TABS.map((t) => t.id)).toEqual(["chat", "schedule"]);
    expect(RAIL_TABS.map((t) => t.label)).toEqual(["Chat", "Schedule"]);
  });

  it("reads any unknown tab as Chat", () => {
    expect(normalizeRailTab("schedule")).toBe("schedule");
    expect(normalizeRailTab("chat")).toBe("chat");
    expect(normalizeRailTab("routines")).toBe("chat");
    expect(normalizeRailTab(undefined)).toBe("chat");
  });

  it("files a bot under the tab for its type", () => {
    expect(railTabForBot(true)).toBe("schedule");
    expect(railTabForBot(false)).toBe("chat");
  });

  it("clamps widths to the bounds and rounds them", () => {
    expect(clampPaneWidth(10, RAIL_WIDTH)).toBe(RAIL_WIDTH.min);
    expect(clampPaneWidth(9999, RAIL_WIDTH)).toBe(RAIL_WIDTH.max);
    expect(clampPaneWidth(301.6, RAIL_WIDTH)).toBe(302);
    expect(clampPaneWidth("abc", RAIL_WIDTH)).toBe(RAIL_WIDTH.def);
    expect(clampPaneWidth(undefined, FILES_WIDTH)).toBe(FILES_WIDTH.def);
  });

  it("reads a saved width, or the default when none is saved or storage fails", () => {
    expect(readPaneWidth(undefined, RAIL_WIDTH_KEY, RAIL_WIDTH)).toBe(RAIL_WIDTH.def);
    expect(readPaneWidth(memoryStorage(), RAIL_WIDTH_KEY, RAIL_WIDTH)).toBe(RAIL_WIDTH.def);
    expect(
      readPaneWidth(memoryStorage({ [RAIL_WIDTH_KEY]: "400" }), RAIL_WIDTH_KEY, RAIL_WIDTH),
    ).toBe(400);
    expect(
      readPaneWidth(memoryStorage({ [RAIL_WIDTH_KEY]: "5" }), RAIL_WIDTH_KEY, RAIL_WIDTH),
    ).toBe(RAIL_WIDTH.min);
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
    };
    expect(readPaneWidth(broken, RAIL_WIDTH_KEY, RAIL_WIDTH)).toBe(RAIL_WIDTH.def);
  });

  it("saves a clamped width and keeps working when storage refuses", () => {
    const store = memoryStorage();
    expect(savePaneWidth(store, FILES_WIDTH_KEY, 9000, FILES_WIDTH)).toBe(FILES_WIDTH.max);
    expect(store.data.get(FILES_WIDTH_KEY)).toBe(String(FILES_WIDTH.max));
    const broken = {
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(savePaneWidth(broken, FILES_WIDTH_KEY, 300, FILES_WIDTH)).toBe(300);
  });

  it("widens the rail when dragged right and the files column when dragged left", () => {
    expect(dragWidth({ startWidth: 300, startX: 100, x: 140, fromRight: true }, RAIL_WIDTH)).toBe(
      340,
    );
    expect(dragWidth({ startWidth: 265, startX: 500, x: 440, fromRight: false }, FILES_WIDTH)).toBe(
      325,
    );
    expect(dragWidth({ startWidth: 300, startX: 100, x: -900, fromRight: true }, RAIL_WIDTH)).toBe(
      RAIL_WIDTH.min,
    );
  });
});

describe("bot tier checklist", () => {
  it("shows every tier, with the switched-off ones unticked", () => {
    const html = botTierRowsHtml(["expensive"]);
    expect(html.match(/data-bt="tier"/g)).toHaveLength(4);
    expect(html).toMatch(/aria-checked="false" data-bt="tier" data-tier="expensive"/);
    expect(html).toMatch(/aria-checked="true" data-bt="tier" data-tier="savings"/);
  });

  it("marks the last tier left on so it cannot be switched off", () => {
    const html = botTierRowsHtml(["free", "savings", "balanced"]);
    expect(html).toMatch(/data-tier="expensive" aria-disabled="true"/);
  });

  it("wraps the rows in a box the form can repaint in place", () => {
    const html = botTierChecklistHtml([]);
    expect(html).toContain('id="btTierBox"');
    expect(html).toContain("Tiers Auto may use");
  });
});
