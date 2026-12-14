import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ROUTING_CATEGORY, createLadder } from "../www/ladder-view.js";
import { routingChartHtml } from "../www/ladder-routing-chart.js";

const here = dirname(fileURLToPath(import.meta.url));
const snapshotText = readFileSync(resolve(here, "../www/ladder-snapshot.json"), "utf8");

// A minimal DOM stand-in, the same as the routing render test uses: enough for the overlay to draw its markup.
function fakeEl(tagName: string) {
  const listeners = new Map<string, Array<(ev: unknown) => void>>();
  const el = {
    tagName,
    innerHTML: "",
    children: [] as unknown[],
    setAttribute: () => {},
    addEventListener: (t: string, fn: (ev: unknown) => void) => {
      listeners.set(t, [...(listeners.get(t) ?? []), fn]);
    },
    dispatch: (t: string, ev: unknown) => {
      for (const fn of listeners.get(t) ?? []) fn(ev);
    },
    appendChild(c: unknown) {
      el.children.push(c);
      return c;
    },
    querySelector: () => null,
    remove: () => {},
    focus: () => {},
    classList: { toggle: () => {} },
  };
  return el;
}

function fakeHost() {
  const body = fakeEl("body");
  const doc = {
    body,
    head: fakeEl("head"),
    createElement: (tag: string) => fakeEl(tag),
    getElementById: () => null,
    addEventListener: () => {},
  };
  const win = { addEventListener: () => {} };
  const overlay = () => body.children[body.children.length - 1] as ReturnType<typeof fakeEl>;
  return { doc, win, overlay };
}

const plan = { aaAvailable: true, tiers: [] };

describe("the model chart's toolbar", () => {
  it("draws a Legend switch beside the Names and Lines switches, all shown on a larger screen", async () => {
    const { doc, win, overlay } = fakeHost();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(snapshotText)) as typeof fetch;
    try {
      const ladder = createLadder({
        doc: doc as never,
        win: win as never,
        getRoutingPlan: () => plan,
      });
      ladder.open({ category: "aa_coding_agent" });
      await new Promise((r) => setTimeout(r, 20));
      const html = overlay().innerHTML;
      expect(html).toContain('class="ltoolbar"');
      expect(html).toContain('id="lLegend" checked');
      expect(html).toContain('id="lNames"');
      expect(html).toContain('id="lLines" checked');
      expect(html).toContain('class="llegend-bands"');
      ladder.close();
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("the Routing ladder overlay's options", () => {
  it("puts Hide untested and the tier key in a dropdown above the list, not in the header row", async () => {
    const { doc, win, overlay } = fakeHost();
    const ladder = createLadder({
      doc: doc as never,
      win: win as never,
      getRoutingPlan: () => plan,
    });
    ladder.open({ category: ROUTING_CATEGORY });
    await new Promise((r) => setTimeout(r, 0));
    const html = overlay().innerHTML;
    const menuAt = html.indexOf('<details class="lmenu" id="lMenu"');
    expect(menuAt).toBeGreaterThan(-1);
    expect(html).toContain("<summary>Options</summary>");
    expect(html).toContain('id="lHideUntested"');
    // The routing list has no names to show, so the Names switch is not offered for it.
    expect(html).not.toContain('id="lNames"');
    // The tier key sits inside the dropdown, so it does not push the list down.
    const keyAt = html.indexOf('class="rlegend"');
    expect(keyAt).toBeGreaterThan(menuAt);
    expect(keyAt).toBeLessThan(html.indexOf("</details>", menuAt));
    ladder.close();
  });
});

describe("the routing chart's tier key", () => {
  it("is drawn with the list by default, as before", () => {
    expect(routingChartHtml(plan)).toContain('class="rlegend"');
  });

  it("can be left out, so the Model Ladder can put it in its options dropdown", () => {
    expect(routingChartHtml(plan, { legend: false })).not.toContain('class="rlegend"');
  });
});
