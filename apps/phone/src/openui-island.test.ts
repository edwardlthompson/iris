import { describe, expect, it, vi } from "vitest";
import {
  createOpenUIIsland,
  parseOpenUITree,
  renderHtmlDocumentThroughIsland,
} from "../www/openui-island.js";

function makeContainer() {
  return { innerHTML: "" };
}

describe("openui-island lifecycle & markdown fallback (S87-19)", () => {
  it("completes a truncated stream once the remaining chunk arrives", () => {
    const container = makeContainer();
    const island = createOpenUIIsland({ container, markdown: "Summary text" });

    const partial = island.push('root = Card("Report", [t1])\nt1 = Text("Hel');
    expect(partial?.ok).toBe(true);
    expect(partial?.pending).toBe(true);

    island.push('lo")');
    const settled = island.settle();
    expect(settled?.ok).toBe(true);
    expect(settled?.pending).toBe(false);
    expect(container.innerHTML).toContain('data-openui-tree="1"');
    expect(container.innerHTML).toContain('data-streaming="0"');
  });

  it("falls back to mandatory markdown with a visible notice on malformed stream", () => {
    const container = makeContainer();
    const island = createOpenUIIsland({ container, markdown: "Fallback markdown body" });
    island.push("<<<not openui at all>>>");
    const res = island.settle();
    expect(res?.ok).toBe(false);
    expect(container.innerHTML).toContain("data-openui-fallback");
    expect(container.innerHTML).toContain("data-openui-notice");
    expect(container.innerHTML).toContain("Fallback markdown body");
    expect(parseOpenUITree('t1 = Text("hi")', { complete: true }).ok).toBe(false);
  });

  it("leaves no root handle or DOM after mount and dispose", () => {
    const unmount = vi.fn();
    const render = vi.fn();
    const openUI = {
      React: { createElement: vi.fn((_t, p) => p) },
      Renderer: {},
      openuiChatLibrary: {},
      createRoot: vi.fn(() => ({ render, unmount })),
    };
    const container = makeContainer();
    const island = createOpenUIIsland({ container, markdown: "md", openUI });
    island.push('root = Card("Hi", [])');
    expect(island.hasRoot()).toBe(true);
    expect(render).toHaveBeenCalledTimes(1);

    island.dispose();
    expect(unmount).toHaveBeenCalledTimes(1);
    expect(island.hasRoot()).toBe(false);
    expect(container.innerHTML).toBe("");
  });

  it("renders an html document through the island with companion markdown present (S87-21)", () => {
    const container = makeContainer();
    const out = renderHtmlDocumentThroughIsland({
      container,
      openui: 'root = Card("Quarterly Report", [b1])\nb1 = Text("All good", "body")',
      markdown: "# Quarterly Report\nAll good",
    });
    expect(out.result?.ok).toBe(true);
    expect(out.markdownPresent).toBe(true);
    expect(container.innerHTML).toContain('data-openui-tree="1"');
    expect(container.innerHTML).toContain("data-doc-markdown");
    expect(container.innerHTML).toContain("Quarterly Report");
  });
});
