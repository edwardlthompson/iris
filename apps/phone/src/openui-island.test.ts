import { describe, expect, it, vi } from "vitest";
import {
  createOpenUIIsland,
  parseOpenUITree,
  renderHtmlDocumentThroughIsland,
  renderOpenUITreeHtml,
} from "../www/openui-island.js";
import { capabilityHelpBannerHtml } from "../www/bots-thread-html.js";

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

  it("auto-closes missing trailing parenthesis in IHPRT-style TaskList blocks and renders open_bot_settings buttons", () => {
    const broken =
      'root = Card("Files updated in place", [tasks, btn])\n' +
      'tasks = TaskList([{label: "checklist.md updated", done: true}, {label: "Remove duplicates", done: false}]\n' +
      'btn = Button("Open Bot Settings", "open_bot_settings", "96f88bf7")';
    const parsed = parseOpenUITree(broken, { complete: true });
    expect(parsed.ok).toBe(true);
    const html = renderOpenUITreeHtml(parsed);
    expect(html).toContain("checklist.md updated");
    expect(html).toContain('data-openui-verb="open_bot_settings"');
    expect(html).toContain('data-openui-target="96f88bf7"');
  });

  it("shows plain-English setting guidance and a one-tap Bot Settings button on permission-blocked replies", () => {
    const chatBanner = capabilityHelpBannerHtml(
      "The Write tool is blocked in this session, and I can't delete files.",
      { id: "96f88bf7", mode: "chat" },
    );
    expect(chatBanner).toContain("data-cap-help");
    expect(chatBanner).toContain("Repo Agent");
    expect(chatBanner).toContain('data-bt="editId"');
    expect(chatBanner).toContain('data-id="96f88bf7"');

    const repoBanner = capabilityHelpBannerHtml("Bash and Edit were both denied.", {
      id: "de91634c",
      mode: "repo",
    });
    expect(repoBanner).toContain("Approval");
    expect(repoBanner).not.toContain("Repo Agent");

    expect(
      capabilityHelpBannerHtml("Everything succeeded cleanly.", { id: "x", mode: "chat" }),
    ).toBe("");
  });
});
