import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ladderPlanView, orderedTierRows } from "../www/ladder-plan-model.js";
import {
  drawRoutingPng,
  routingBarRowsHtml,
  routingChartHtml,
  routingFlatRows,
  routingPngLayout,
} from "../www/ladder-routing-chart.js";
import {
  DEFAULT_SOURCE_ORDER,
  cleanSourceOrder,
  firstChoicesByTier,
  firstChoicesHtml,
  isSourceOrderDragging,
  moveSource,
  moveVisibleSource,
  orderStateMessage,
  reorderSourceDrop,
  setSourceOrderDragging,
  sourceOrderListHtml,
  visibleSourceOrder,
} from "../www/routing-source-order-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const toolsUi = readFileSync(join(www, "tools-ui.js"), "utf8");

describe("Routing menu source order list (S90-07)", () => {
  it("renders 44px Move up/down buttons, disables first up and last down, and includes Reset", () => {
    const html = sourceOrderListHtml(DEFAULT_SOURCE_ORDER);
    expect(html).toContain('aria-label="Move Claude Code up"');
    expect(html).toContain('class="srcOrderBtn"');
    expect(html).toContain("flex:0 0 44px;width:44px;height:44px");
    expect(html).not.toMatch(/class="opt"[^>]*data-src-move=/);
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
    expect(
      reorderSourceDrop(["vendor:google", "leg:claude", "pool"], "pool", "vendor:google"),
    ).toEqual(["pool", "vendor:google", "leg:claude"]);
    expect(toolsUi).toContain("saveLegOrderLocal(order);");
    expect(toolsUi).toContain("onOrder?.(order);");
  });
});

describe("First choice per enabled tier preview (S90-08)", () => {
  it("renders one line per enabled tier naming the model the order would pick first", () => {
    const models = [
      {
        id: "pool:venice/gemini-2.5-flash-lite",
        leg: "pool",
        label: "Gemini 2.5 Flash Lite",
        level: "savings",
        score: 32,
        remainingPct: 100,
      },
      {
        id: "claude:haiku-5.5",
        leg: "claude",
        label: "Claude Haiku 5.5",
        level: "savings",
        score: 55,
        remainingPct: 100,
      },
      {
        id: "ollama:qwen",
        leg: "ollama",
        label: "Local Qwen",
        level: "free",
        score: 40,
        remainingPct: 100,
      },
    ];
    const order = ["vendor:google", "leg:claude", "pool", "leg:ollama"];
    const disabled = ["balanced", "expensive"];
    const rows = firstChoicesByTier(order, disabled, models);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.tier === "free")?.model?.id).toBe("ollama:qwen");
    expect(rows.find((r) => r.tier === "savings")?.model?.id).toBe(
      "pool:venice/gemini-2.5-flash-lite",
    );

    const html = firstChoicesHtml(order, disabled, models);
    expect(html.match(/data-src-preview=/g)?.length).toBe(2);
    expect(html).toContain("Gemini 2.5 Flash Lite");
    expect(html).toContain("Local Qwen");
  });

  it("does not repeat the source name when the model label already includes it", () => {
    const html = firstChoicesHtml(
      ["leg:antigravity"],
      ["free", "balanced", "expensive"],
      [
        {
          id: "ag:gpt-oss-120b",
          leg: "antigravity",
          label: "Antigravity · GPT-OSS 120B",
          level: "savings",
          score: 30,
          remainingPct: 100,
        },
      ],
    );
    expect(html).toContain("Antigravity · GPT-OSS 120B");
    expect(html).not.toContain("Antigravity · GPT-OSS 120B · Antigravity");
  });
});

describe("Drag with repaint suppression (S90-09)", () => {
  it("shares the dragging flag between tools-ui and ladder-plan-view, supports touch pointer drag, and computes drop order cleanly", () => {
    const ladderView = readFileSync(join(www, "ladder-plan-view.js"), "utf8");
    expect(ladderView).toContain("if (isSourceOrderDragging())");
    setSourceOrderDragging(true);
    expect(isSourceOrderDragging()).toBe(true);
    setSourceOrderDragging(false);
    expect(isSourceOrderDragging()).toBe(false);
    expect(toolsUi).toContain("setSourceOrderDragging(Boolean(draggedId))");
    expect(toolsUi).toContain("reorderVisibleSourceDrop(order, fromId, targetId)");
    expect(toolsUi).toContain('addEventListener("pointerdown", onTouchDown)');
    expect(toolsUi).toContain('addEventListener("pointermove", onTouchMove, { passive: false })');
    expect(toolsUi).toContain("elementFromPoint");
    expect(
      reorderSourceDrop(["leg:claude", "vendor:google", "pool"], "pool", "leg:claude"),
    ).toEqual(["pool", "leg:claude", "vendor:google"]);
  });
});

describe("Ladder page My order mode (S90-10)", () => {
  it("preserves legId in rowOf, orders rows by source instead of score, and ranks first source first", () => {
    const plan = {
      aaAvailable: true,
      tiers: [
        {
          tier: "savings",
          models: [
            {
              id: "claude:haiku-5.5",
              label: "Claude Haiku 5.5",
              leg: "claude",
              tier: "savings",
              aaScore: 55,
            },
            {
              id: "pool:venice/gemini-2.5-flash-lite",
              label: "Gemini 2.5 Flash Lite",
              leg: "pool",
              tier: "savings",
              aaScore: 32,
            },
          ],
        },
        {
          tier: "free",
          models: [
            { id: "ollama:qwen", label: "Local Qwen", leg: "ollama", tier: "free", aaScore: 40 },
          ],
        },
      ],
      complications: [],
    };
    const view = ladderPlanView(plan);
    expect(view.tiers[0].rows[1].legId).toBe("pool");
    expect(view.tiers[0].rows[1].leg).toBe("Venice pool");

    const order = ["vendor:google", "leg:claude", "leg:ollama"];
    const rows = orderedTierRows(view.tiers, order);
    expect(rows[0].label).toBe("Gemini 2.5 Flash Lite");
    expect(rows[0].rank).toBe(1);
    expect(rows[0].first).toBe(true);
    expect(rows[0].sourceLabel).toBe("Google (pool)");
    expect(rows[1].label).toBe("Claude Haiku 5.5");
    expect(rows[1].first).toBe(false);

    const flat = routingFlatRows(plan, { myOrder: true, legOrder: order });
    expect(flat.map((r) => r.label)).toEqual([
      "Gemini 2.5 Flash Lite",
      "Claude Haiku 5.5",
      "Local Qwen",
    ]);
    expect(flat[0].position).toBe(1);
    const barHtml = routingBarRowsHtml(flat, { scale: 100 });
    expect(barHtml).toContain("Google (pool) · Venice pool");
    expect(barHtml).not.toContain("Claude Code · Claude Code");
    expect(barHtml).toContain(">Claude Code<");
  });
});

describe("Four mode-conditional strings (S90-11)", () => {
  it("reports order Iris tries in order mode and keeps ranking wording in score modes across all four surfaces", () => {
    const plan = {
      aaAvailable: true,
      tiers: [
        {
          tier: "savings",
          models: [
            { id: "claude:haiku-5.5", label: "Haiku", leg: "claude", tier: "savings", aaScore: 55 },
          ],
        },
      ],
      complications: [],
    };
    expect(readFileSync(join(www, "ladder-plan-model.js"), "utf8")).toContain("order Iris tries");
    expect(readFileSync(join(www, "ladder-plan-view.js"), "utf8")).toContain(
      "Order Iris tries based on your configured source order",
    );
    expect(routingChartHtml(plan, { myOrder: true, legOrder: ["leg:claude"] })).toContain(
      "Order Iris tries based on your configured source order",
    );
    expect(routingChartHtml(plan, { myOrder: false })).toContain("not the order Iris tries");

    const texts: string[] = [];
    const ctx = {
      fillStyle: "",
      font: "",
      fillRect: () => {},
      fillText: (t: string) => texts.push(t),
      beginPath: () => {},
      arc: () => {},
      fill: () => {},
      measureText: (t: string) => ({ width: t.length * 7 }),
    };
    drawRoutingPng(ctx, { width: 1600, height: 300, rows: [], myOrder: true });
    expect(texts.join(" ")).toContain("Order Iris tries based on your configured source order");
    texts.length = 0;
    drawRoutingPng(ctx, { width: 1600, height: 300, rows: [], myOrder: false });
    expect(texts.join(" ")).toContain("stage 1 picks per prompt");
  });
});

describe("PNG export follows active mode (S90-12)", () => {
  it("matches source order in routingPngLayout when myOrder is enabled and keeps score order otherwise", () => {
    const plan = {
      aaAvailable: true,
      tiers: [
        {
          tier: "savings",
          models: [
            {
              id: "claude:haiku-5.5",
              label: "Haiku 5.5",
              leg: "claude",
              tier: "savings",
              aaScore: 55,
            },
            {
              id: "pool:venice/gemini-lite",
              label: "Gemini Lite",
              leg: "pool",
              tier: "savings",
              aaScore: 32,
            },
          ],
        },
      ],
      complications: [],
    };
    const byOrder = routingPngLayout(plan, {
      myOrder: true,
      legOrder: ["vendor:google", "leg:claude"],
    });
    expect(byOrder.myOrder).toBe(true);
    expect(byOrder.rows.map((r) => r.label)).toEqual(["Gemini Lite", "Haiku 5.5"]);
    const byScore = routingPngLayout(plan, { myOrder: false });
    expect(byScore.rows.map((r) => r.label)).toEqual(["Haiku 5.5", "Gemini Lite"]);
  });
});

describe("Empty, single-source, unfunded, and all-exhausted states (S90-13)", () => {
  it("renders explicit sentences for every degenerate state instead of an empty list", () => {
    expect(
      orderStateMessage({
        order: ["vendor:google"],
        models: [{ id: "pool:venice/gemini-lite", leg: "pool", remainingPct: 100 }],
      }),
    ).toContain("Only one source");
    expect(
      orderStateMessage({
        order: ["vendor:google", "leg:claude"],
        models: [
          { id: "pool:venice/gemini-lite", leg: "pool", remainingPct: 0 },
          { id: "claude:haiku", leg: "claude", remainingPct: 0 },
        ],
      }),
    ).toContain("Every source is exhausted");
    expect(
      orderStateMessage({
        order: ["vendor:google", "leg:claude"],
        models: [{ id: "claude:haiku", leg: "claude", remainingPct: 100 }],
      }),
    ).toContain("No funded models in Google (pool)");
    expect(
      orderStateMessage({ order: DEFAULT_SOURCE_ORDER, models: [], hasSavedPrefs: false }),
    ).toContain("No saved source order yet");
    expect(sourceOrderListHtml(["vendor:google"], { models: [], hasSavedPrefs: true })).toContain(
      'data-src-state="1"',
    );
  });
});

describe("Order list accessibility (S90-14)", () => {
  it("uses semantic ordered list, polite live region move announcements, and focus retention", () => {
    const html = sourceOrderListHtml(DEFAULT_SOURCE_ORDER);
    expect(html).toContain('<ol class="srcOrderList" aria-label="Routing source order"');
    expect(html).toContain('<li class="srcOrderRow"');
    expect(toolsUi).toContain(
      'id="srcOrderLive" role="status" aria-live="polite" aria-atomic="true"',
    );
    expect(toolsUi).toContain("Moved ${sourceLabel(id)} to position ${pos} of ${vis.length}.");
    expect(toolsUi).toContain("sheet.querySelector?.(sel)?.focus?.()");
  });
});

describe("Connected-only sorting & Auto source toggle (S91-01, S91-03)", () => {
  it("hides unconnected legs without dropping them from saved legOrder when reordering visible rows", () => {
    const legs = [
      { id: "claude", connected: true, disconnected: false },
      { id: "cursor", connected: false, disconnected: false },
      { id: "antigravity", connected: true, disconnected: false },
      { id: "grok", connected: false, disconnected: true },
      { id: "codex", connected: false, disconnected: false },
      { id: "venice", connected: true, disconnected: false },
      { id: "ollama", connected: false, disconnected: false },
    ];
    expect(visibleSourceOrder(DEFAULT_SOURCE_ORDER, legs)).toEqual([
      "leg:claude",
      "leg:antigravity",
      "pool",
    ]);
    const moved = moveVisibleSource(DEFAULT_SOURCE_ORDER, "leg:claude", 1, legs);
    expect(visibleSourceOrder(moved, legs)).toEqual(["leg:antigravity", "leg:claude", "pool"]);
    expect(moved).toContain("leg:cursor");
    expect(moved).toContain("leg:ollama");
    const html = sourceOrderListHtml(DEFAULT_SOURCE_ORDER, { legs });
    expect(html).toContain("Claude Code");
    expect(html).toContain("Antigravity");
    expect(html).not.toContain('data-src-row="leg:cursor"');
    expect(html).not.toContain('data-src-row="leg:ollama"');
  });

  it("grays out and disables source rows when Auto toggle is on, and previews by score", () => {
    const html = sourceOrderListHtml(DEFAULT_SOURCE_ORDER, {
      includeAutoToggle: true,
      autoOrder: true,
    });
    expect(html).toContain('id="srcOrderAuto"');
    expect(html).toContain(" checked");
    expect(html).toContain("srcOrderWrap is-auto");
    expect(html).toContain("opacity:.45;pointer-events:none");
    expect(html).toContain('draggable="false"');
    expect(html).toContain(
      'data-src-reset="1" style="min-height:44px;opacity:.45;pointer-events:none" disabled',
    );

    const models = [
      {
        id: "pool:venice/gemini-2.5-flash-lite",
        leg: "pool",
        label: "Gemini 2.5 Flash Lite",
        level: "savings",
        score: 32,
        remainingPct: 100,
      },
      {
        id: "claude:haiku-5.5",
        leg: "claude",
        label: "Claude Haiku 5.5",
        level: "savings",
        score: 55,
        remainingPct: 100,
      },
    ];
    const order = ["vendor:google", "leg:claude"];
    const manual = firstChoicesByTier(order, ["free", "balanced", "expensive"], models, {
      autoOrder: false,
    });
    const auto = firstChoicesByTier(order, ["free", "balanced", "expensive"], models, {
      autoOrder: true,
    });
    expect(manual[0].model?.id).toBe("pool:venice/gemini-2.5-flash-lite");
    expect(auto[0].model?.id).toBe("claude:haiku-5.5");
  });
});
