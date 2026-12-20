import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  barPercent,
  drawRoutingPng,
  ROUTING_CSS,
  ROUTING_ROW_CSS,
  routingBarRowsHtml,
  routingChartHtml,
  routingChartTiers,
  routingFlatRows,
  routingPngLayout,
} from "../www/ladder-routing-chart.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, "../www", file), "utf8");

// A plan shaped like the host's ladderPlan: funded models per tier, already in AA order.
const plan = {
  aaAvailable: true,
  tiers: [
    {
      tier: "savings",
      models: [
        { id: "venice/hy4", label: "Tencent: Hy4", leg: "pool", tier: "savings", aaScore: 34.3 },
        { id: "deepseek", label: "DeepSeek V3.2", leg: "pool", tier: "savings", aaScore: 34.1 },
        { id: "unscored", label: "Some <Model>", leg: "claude", tier: "savings", aaScore: null },
      ],
    },
    {
      tier: "balanced",
      models: [
        {
          id: "sonnet",
          label: "Claude Sonnet 5.5",
          leg: "claude",
          tier: "balanced",
          aaScore: 52.8,
        },
      ],
    },
    { tier: "expensive", models: [] },
  ],
  complications: [],
};

describe("routingChartTiers", () => {
  it("lists the four tiers, cheapest first, in the router's order", () => {
    const tiers = routingChartTiers(plan);
    expect(tiers.map((t) => t.tier)).toEqual(["free", "savings", "balanced", "expensive"]);
    expect(tiers[1]!.rows.map((r) => r.label)).toEqual([
      "Tencent: Hy4",
      "DeepSeek V3.2",
      "Some <Model>",
    ]);
  });

  it("marks the first row of a tier as the first choice, with Hy4 first in Savings", () => {
    const savings = routingChartTiers(plan)[1]!;
    expect(savings.rows[0]!.first).toBe(true);
    expect(savings.rows.slice(1).every((r) => !r.first)).toBe(true);
  });

  it("scales bars to the plan's highest AA score, and gives unscored models no bar", () => {
    const [, savings, balanced] = routingChartTiers(plan);
    expect(balanced!.rows[0]!.barPct).toBe(100);
    expect(savings!.rows[0]!.barPct).toBeCloseTo((34.3 / 52.8) * 100, 1);
    expect(savings!.rows[2]!.barPct).toBe(0);
    expect(savings!.rows[2]!.score).toBe("no AA score");
  });

  it("names the leg in words a person knows", () => {
    const savings = routingChartTiers(plan)[1]!;
    expect(savings.rows[0]!.leg).toBe("Venice pool");
  });
});

describe("routingChartHtml", () => {
  it("draws one list with the first choice of each tier in bold", () => {
    const html = routingChartHtml(plan);
    expect(html).not.toContain("rt-savings");
    expect(html).toContain('class="rrow first"');
    expect(html).toContain("Tencent: Hy4");
  });

  it("puts a legend of the three tier colours at the top of the list", () => {
    const html = routingChartHtml(plan);
    expect(html.indexOf('class="rlegend"')).toBeLessThan(html.indexOf('class="rlist"'));
    for (const title of ["Savings", "Balanced", "Expensive"]) {
      expect(html).toContain(`</i>${title}</span>`);
    }
  });

  it("colours each row's dot by its tier", () => {
    const html = routingChartHtml(plan);
    expect(html).toContain('<i class="rdot" style="background:#2196f3" title="Balanced">');
    expect(html).toContain('<i class="rdot" style="background:#4caf50" title="Savings">');
  });

  it("colours each bar by its tier and gives the leg its own cell, as the saved PNG does", () => {
    const html = routingChartHtml(plan);
    expect(html).toContain('<i style="width:100%;background:#2196f3"></i>');
    expect(html).toContain('background:#4caf50"></i>');
    expect(html).toContain('<span class="rleg">Venice pool</span>');
    expect(html).toContain('<span class="rnm">Tencent: Hy4</span>');
  });

  it("escapes model labels", () => {
    const html = routingChartHtml(plan);
    expect(html).toContain("Some &lt;Model&gt;");
    expect(html).not.toContain("Some <Model>");
  });

  it("says so while the host's plan has not arrived", () => {
    expect(routingChartHtml(null)).toContain("Waiting for the routing ladder from your Iris host.");
  });

  it("says so when no model is funded at all", () => {
    expect(routingChartHtml({ aaAvailable: true, tiers: [] })).toContain(
      "No funded models to list.",
    );
  });

  it("lists models from highest to lowest AA score, untested last", () => {
    const labels = routingFlatRows(plan).map((r) => r.label);
    expect(labels).toEqual(["Claude Sonnet 5.5", "Tencent: Hy4", "DeepSeek V3.2", "Some <Model>"]);
    const html = routingChartHtml(plan);
    expect(html.indexOf("Claude Sonnet 5.5")).toBeLessThan(html.indexOf("Tencent: Hy4"));
    expect(html.indexOf("Tencent: Hy4")).toBeLessThan(html.indexOf("Some &lt;Model&gt;"));
  });

  it("numbers the list from the top score down", () => {
    expect(routingFlatRows(plan).map((r) => r.position)).toEqual([1, 2, 3, 4]);
  });

  it("always draws every bar, with no option to hide them, and keeps the names and scores", () => {
    const html = routingChartHtml(plan);
    expect(html.match(/class="rbar"/g)?.length).toBe(4);
    expect(html).not.toContain('class="rbar" hidden');
    expect(routingChartHtml(plan, { bars: false })).not.toContain('class="rbar" hidden');
    expect(html).toContain("Tencent: Hy4");
    expect(html).toContain("34.3%");
  });

  it("explains the fallback when AA is not available", () => {
    const html = routingChartHtml({ ...plan, aaAvailable: false });
    expect(html).toContain("tier order, and the bars fill once the scores load");
  });

  it("hides untested models when the Hide untested filter is on, and says how many", () => {
    const html = routingChartHtml(plan, { scoredOnly: true });
    expect(html).not.toContain("Some &lt;Model&gt;");
    expect(html).toContain("Tencent: Hy4");
    expect(html).toContain("1 untested hidden.");
  });

  it("keeps untested models when the filter is off", () => {
    expect(routingChartHtml(plan)).toContain("Some &lt;Model&gt;");
    expect(routingChartHtml(plan)).not.toContain("untested hidden");
  });

  it("ignores Hide untested when no model has an AA score, so the list is not emptied", () => {
    const noScores = {
      aaAvailable: false,
      tiers: [
        {
          tier: "savings",
          models: [{ id: "a", label: "Alpha", leg: "claude", tier: "savings", aaScore: null }],
        },
        { tier: "balanced", models: [] },
        { tier: "expensive", models: [] },
      ],
      complications: [],
    };
    const html = routingChartHtml(noScores, { scoredOnly: true });
    expect(html).toContain("Alpha");
    expect(html).not.toContain("No funded models to list.");
    expect(html).not.toContain("untested hidden");
  });
});

describe("routingChartTiers with scoredOnly", () => {
  it("drops unscored models and keeps the router's order of the rest", () => {
    const savings = routingChartTiers(plan, { scoredOnly: true })[1]!;
    expect(savings.rows.map((r) => r.label)).toEqual(["Tencent: Hy4", "DeepSeek V3.2"]);
    expect(savings.hidden).toBe(1);
  });
});

describe("barPercent", () => {
  it("is a share of the scale to one decimal, and never more than a full bar", () => {
    expect(barPercent(50, 50)).toBe(100);
    expect(barPercent(25, 50)).toBe(50);
    expect(barPercent(60, 50)).toBe(100);
    expect(barPercent(33.333, 100)).toBe(33.3);
  });

  it("is an empty bar with no score or no scale", () => {
    expect(barPercent(null, 50)).toBe(0);
    expect(barPercent(30, 0)).toBe(0);
  });
});

describe("routingBarRowsHtml, the settings page's lists", () => {
  const row = (over: Record<string, unknown>) => ({
    label: "Model",
    leg: "Claude Code",
    score: "AA 50%",
    value: 50,
    tier: "savings",
    first: false,
    ...over,
  });

  it("draws one bar per row, each to its share of the list's scale, in the tier's colour", () => {
    const html = routingBarRowsHtml(
      [row({ label: "Top", first: true }), row({ label: "Half", value: 25, score: "AA 25%" })],
      { scale: 50 },
    );
    expect(html).toContain('<i style="width:100%;background:#4caf50"></i>');
    expect(html).toContain('<i style="width:50%;background:#4caf50"></i>');
  });

  it("leaves a model with no AA score an empty bar", () => {
    const html = routingBarRowsHtml(
      [row({ label: "New", value: null, score: "no AA score", tier: "balanced" })],
      { scale: 50 },
    );
    expect(html).toContain('<i style="width:0%;background:#2196f3"></i>');
    expect(html).toContain("no AA score");
  });

  it("marks the router's first choice as tried first when the page asks, and only that row", () => {
    const html = routingBarRowsHtml([row({ label: "A", first: true }), row({ label: "B" })], {
      scale: 50,
      tried: true,
    });
    expect(html.match(/tried first/g)?.length).toBe(1);
    expect(html.match(/class="rrow first"/g)?.length).toBe(1);
  });

  it("shows the first choice in bold alone on the chart, with no 'tried first' text", () => {
    const html = routingBarRowsHtml([row({ label: "A", first: true })], { scale: 50 });
    expect(html).toContain('class="rrow first"');
    expect(html).not.toContain("tried first");
  });

  it("numbers the rows in the order given, and escapes names", () => {
    const html = routingBarRowsHtml([row({ label: "<b>x</b>" }), row({ label: "y" })], {
      scale: 50,
    });
    expect(html.indexOf('class="rrk">1.')).toBeLessThan(html.indexOf('class="rrk">2.'));
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  it("says so for an empty list", () => {
    expect(routingBarRowsHtml([], { scale: 50 })).toContain("No funded models to list.");
  });

  it("keeps the row styles inside the chart's styles, so the overlay and the page draw the same rows", () => {
    expect(ROUTING_CSS).toContain(ROUTING_ROW_CSS);
    expect(ROUTING_ROW_CSS).toContain(".rbar{");
  });
});

describe("the routing PNG", () => {
  it("leaves out every model without an AA score", () => {
    const layout = routingPngLayout(plan);
    const labels = layout.rows.map((r) => r.label);
    expect(labels).toEqual(["Claude Sonnet 5.5", "Tencent: Hy4", "DeepSeek V3.2"]);
    expect(labels).not.toContain("Some <Model>");
  });

  it("sizes the canvas to the rows it draws", () => {
    const short = routingPngLayout({ aaAvailable: true, tiers: [] });
    const full = routingPngLayout(plan);
    expect(full.height).toBeGreaterThan(short.height);
    expect(full.width).toBe(1600);
  });

  it("draws one list sorted by score, with the tier legend and bold first choices", () => {
    const layout = routingPngLayout(plan);
    expect(layout.rows.map((r) => r.position)).toEqual([1, 2, 3]);
    expect(layout.rows.map((r) => r.first)).toEqual([true, true, false]);
    expect(layout.rows[0]!.tier).toBe("balanced");
  });

  it("draws the title, every scored row and the score text onto the canvas", () => {
    const calls: Array<[string, ...unknown[]]> = [];
    const ctx = new Proxy(
      {
        measureText: (t: string) => ({ width: t.length * 7 }),
        fillStyle: "",
        font: "",
      } as Record<string, unknown>,
      {
        get(target, key: string) {
          if (key in target) return target[key];
          return (...args: unknown[]) => calls.push([key, ...args]);
        },
        set(target, key: string, value) {
          target[key] = value;
          return true;
        },
      },
    ) as unknown as CanvasRenderingContext2D;
    drawRoutingPng(ctx, routingPngLayout(plan));
    const texts = calls.filter((c) => c[0] === "fillText").map((c) => String(c[1]));
    expect(texts).toContain("Iris Routing Ladder");
    expect(texts).toContain("Tencent: Hy4");
    expect(texts).toContain("AA 52.8%");
    expect(texts).toContain("Balanced");
    expect(texts).not.toContain("Some <Model>");
    expect(texts).not.toContain("BALANCED");
  });
});

describe("the Model Ladder offers the routing chart", () => {
  const ladder = read("ladder-view.js");
  const boot = read("boot.js");

  it("adds a routing option to the category list", () => {
    expect(ladder).toContain('[ROUTING_CATEGORY, "Routing ladder (what Iris routes to)"]');
  });

  it("keeps the Routing menu as the host's bar list", () => {
    expect(ladder).toContain("const routingBody =");
    expect(ladder).toContain(
      "routingChartHtml(getRoutingPlan(), { scoredOnly: hideUntested, legend: false, frontierOnly })",
    );
    expect(ladder).toMatch(
      /category === ROUTING_CATEGORY && routingList \? routingMarkup\(\) : benchmarkMarkup\(mode\)/,
    );
    expect(ladder).toContain("return headerHtml() + routingBody;");
    expect(ladder).toContain("routingList = opts.category === ROUTING_CATEGORY;");
    expect(boot).toContain("getRoutingPlan: () => ladderPlan");
  });

  it("draws the Model Ladder's Routing option as the AA Coding Agent chart, with host funding", () => {
    // The Routing option is the same category, but it is not the list: it charts the scores the router orders by.
    expect(ladder).toContain(
      'const source = requested === ROUTING_CATEGORY ? "aa_coding_agent" : requested;',
    );
    expect(ladder).toContain("setCards(snapshot.byCategory[source], false, source)");
    expect(ladder).toContain("if (requested !== ROUTING_CATEGORY) routingList = false;");
    expect(ladder).toContain("const plotted = fundedCards()");
    expect(ladder).toContain(
      "if (!cards.length && !(category === ROUTING_CATEGORY && routingList)) {",
    );
  });

  it("keeps Save PNG on the routing list, and routes it to the scored-only export", () => {
    expect(ladder).toContain(
      '<button type="button" class="lshare" id="lShare" aria-label="Save PNG">Save PNG</button>',
    );
    expect(ladder).toContain(
      "if (category === ROUTING_CATEGORY && routingList) return void sharePngRouting();",
    );
    expect(ladder).toContain('savePng(canvas, "iris-routing-ladder.png");');
  });

  it("offers a Hide untested and Ladder rungs only filter on the routing list, saved with the other toggles", () => {
    expect(ladder).toContain('id="lHideUntested"');
    expect(ladder).toContain('id="lFrontierOnly"');
    expect(ladder).toContain("scoredOnly: hideUntested");
    expect(ladder).toContain(
      "writeJson(PREFS_KEY, { category, showNames, showLines, hideUntested, frontierOnly, showLegend });",
    );
  });

  it("filters Save PNG to frontier + top local models when frontierOnly is active", () => {
    const mixed = {
      aaAvailable: true,
      tiers: [
        {
          tier: "free",
          models: [
            {
              id: "ollama:qwen35",
              label: "Local · Qwen 3.5 27B",
              leg: "ollama",
              tier: "free",
              aaScore: 32.2,
            },
            {
              id: "ollama:small",
              label: "Local · Small 7B",
              leg: "ollama",
              tier: "free",
              aaScore: 10.0,
            },
          ],
        },
        {
          tier: "savings",
          models: [
            {
              id: "v:mid",
              label: "Mid Paid",
              leg: "pool",
              tier: "savings",
              aaScore: 25.0,
              frontier: true,
            },
            {
              id: "v:weak",
              label: "Weak Paid",
              leg: "pool",
              tier: "savings",
              aaScore: 20.0,
              frontier: false,
            },
          ],
        },
      ],
    };
    const layout = routingPngLayout(mixed, { frontierOnly: true });
    expect(layout.rows.map((r) => r.label)).toEqual(["Local · Qwen 3.5 27B", "Mid Paid"]);
  });

  it("gives the routing list no Lines toggle, since its bars are always drawn", () => {
    expect(ladder).toMatch(/isRouting \? "" : `<label class="ltog/);
    expect(ladder).not.toContain("if (category === ROUTING_CATEGORY && routingList) repaint();");
  });

  it("precaches the routing chart module for offline use", () => {
    expect(read("sw.js")).toContain('"./ladder-routing-chart.js"');
  });
});
