import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ROUTING_CATEGORY, createLadder } from "../www/ladder-view.js";

const here = dirname(fileURLToPath(import.meta.url));
const snapshotText = readFileSync(resolve(here, "../www/ladder-snapshot.json"), "utf8");

// A minimal DOM stand-in: enough for the chart to open and repaint without a browser.
type El = {
  tagName: string;
  innerHTML: string;
  children: El[];
  setAttribute: (k: string, v: string) => void;
  addEventListener: (t: string, fn: (ev: unknown) => void) => void;
  dispatch: (t: string, ev: unknown) => void;
  appendChild: (c: El) => El;
  querySelector: () => null;
  remove: () => void;
  focus: () => void;
  classList: { toggle: () => void };
};

function fakeEl(tagName: string): El {
  const listeners = new Map<string, Array<(ev: unknown) => void>>();
  const el: El = {
    tagName,
    innerHTML: "",
    children: [],
    setAttribute: () => {},
    addEventListener: (t, fn) => {
      listeners.set(t, [...(listeners.get(t) ?? []), fn]);
    },
    dispatch: (t, ev) => {
      for (const fn of listeners.get(t) ?? []) fn(ev);
    },
    appendChild(c) {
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
  const head = fakeEl("head");
  const doc = {
    body,
    head,
    createElement: (tag: string) => fakeEl(tag),
    getElementById: () => null,
    addEventListener: () => {},
  };
  const win = { addEventListener: () => {} };
  // The overlay is the element the chart appends to <body>.
  const overlay = () => body.children[body.children.length - 1];
  return { doc, win, overlay };
}

describe("model ladder: routing list renders without a benchmark chart", () => {
  it("opens on the routing category and draws the routing list", async () => {
    const { doc, win, overlay } = fakeHost();
    const ladder = createLadder({
      doc: doc as never,
      win: win as never,
      getRoutingPlan: () => ({ tiers: [], aaAvailable: true }),
    });
    ladder.open({ category: ROUTING_CATEGORY });
    // Before the fix this threw "Cannot destructure property 'scales' of 'chart' as it is null".
    await new Promise((r) => setTimeout(r, 0));
    const html = overlay().innerHTML;
    expect(html).toContain('class="lhead"');
    expect(html).toContain("Routing order from your Iris host");
    expect(html).toContain('id="lCategory"');
    ladder.close();
  });

  it("repaints the routing list on refresh() without reading a chart", async () => {
    const { doc, win, overlay } = fakeHost();
    const ladder = createLadder({
      doc: doc as never,
      win: win as never,
      getRoutingPlan: () => ({ tiers: [], aaAvailable: true }),
    });
    ladder.open({ category: ROUTING_CATEGORY });
    await new Promise((r) => setTimeout(r, 0));
    expect(() => ladder.refresh()).not.toThrow();
    expect(overlay().innerHTML).toContain("Routing order from your Iris host");
    ladder.close();
  });

  it("still draws the benchmark chart after switching back from routing", async () => {
    const { doc, win, overlay } = fakeHost();
    const realFetch = globalThis.fetch;
    // The bundled snapshot is the only data source the chart reads on this path.
    globalThis.fetch = (async () => new Response(snapshotText)) as typeof fetch;
    try {
      const ladder = createLadder({
        doc: doc as never,
        win: win as never,
        getRoutingPlan: () => ({ tiers: [], aaAvailable: true }),
      });
      ladder.open({ category: ROUTING_CATEGORY });
      await new Promise((r) => setTimeout(r, 0));
      expect(overlay().innerHTML).toContain("Routing order from your Iris host");
      // The user picks a benchmark category in the open overlay: the same change event the select fires.
      overlay().dispatch("change", { target: { id: "lCategory", value: "coding" } });
      await new Promise((r) => setTimeout(r, 20));
      expect(overlay().innerHTML).toContain('class="lchart"');
      expect(overlay().innerHTML).not.toContain("Routing order from your Iris host");
      ladder.close();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("a later Model Ladder open draws the benchmark chart, not the routing list left open earlier", async () => {
    const { doc, win, overlay } = fakeHost();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(snapshotText)) as typeof fetch;
    try {
      const ladder = createLadder({
        doc: doc as never,
        win: win as never,
        getRoutingPlan: () => ({ tiers: [], aaAvailable: true }),
      });
      // Open from the Routing menu, then close it.
      ladder.open({ category: ROUTING_CATEGORY });
      await new Promise((r) => setTimeout(r, 0));
      expect(overlay().innerHTML).toContain("Routing order from your Iris host");
      ladder.close();
      // The Model Ladder button opens with no category. The saved Routing category still has to draw the chart.
      ladder.open();
      await new Promise((r) => setTimeout(r, 20));
      expect(overlay().innerHTML).toContain('class="lchart"');
      expect(overlay().innerHTML).not.toContain("Routing order from your Iris host");
      ladder.close();
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
