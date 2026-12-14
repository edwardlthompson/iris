import { describe, expect, it } from "vitest";
import { NODE_UI_ACTIONS, runNodeUiAction } from "../www/node-actions-ui.js";

/** Minimal DOM stub so UI actions are testable without a browser. */
function doc() {
  const make = (tag: string, props: Record<string, unknown> = {}) => {
    const node: Record<string, unknown> = {
      tagName: tag.toUpperCase(),
      hidden: false,
      id: "",
      value: "",
      textContent: "",
      innerText: "",
      getAttribute: () => null,
      getBoundingClientRect: () => ({ width: 10, height: 10 }),
      dispatchEvent: () => true,
      click: () => {
        clicked.push(node);
      },
      ...props,
    };
    return node;
  };
  const clicked: Array<Record<string, unknown>> = [];
  const nodes: Record<string, Record<string, unknown>> = {};
  const document = {
    querySelector: (s: string) => nodes[s] ?? null,
    querySelectorAll: () => Object.values(nodes),
  };
  return { document, nodes, make, clicked };
}

describe("node UI actions drive the app by selector, not screenshots", () => {
  it("clicks an element", () => {
    const { document, nodes, make, clicked } = doc();
    nodes["#send"] = make("button", { id: "send" });
    const res = runNodeUiAction({ action: "ui_click", selector: "#send" }, document as never);
    expect(res).toEqual({ ok: true, data: "Clicked #send" });
    expect(clicked).toHaveLength(1);
  });

  it("fills an input and fires input/change events", () => {
    const { document, nodes, make } = doc();
    const events: string[] = [];
    nodes["#draft"] = make("input", {
      id: "draft",
      dispatchEvent: (e: { type: string }) => events.push(e.type),
    });
    const res = runNodeUiAction(
      { action: "ui_fill", selector: "#draft", text: "hello agent" },
      document as never,
    );
    expect(res.ok).toBe(true);
    expect(nodes["#draft"].value).toBe("hello agent");
    expect(events).toEqual(["input", "change"]);
  });

  it("extracts text from a selector", () => {
    const { document, nodes, make } = doc();
    nodes["#status"] = make("div", { id: "status", innerText: "  Build passed  " });
    expect(
      runNodeUiAction({ action: "ui_extract", selector: "#status" }, document as never),
    ).toEqual({
      ok: true,
      data: "Build passed",
    });
  });

  it("snapshots visible controls", () => {
    const { document, nodes, make } = doc();
    nodes["#a"] = make("button", { id: "a", textContent: "Send" });
    nodes["#b"] = make("a", { id: "b", textContent: "Docs" });
    nodes["#c"] = make("button", { id: "c", hidden: true, textContent: "Hidden" });
    const res = runNodeUiAction({ action: "ui_snapshot" }, document as never);
    expect(res.ok).toBe(true);
    expect(res.data).toContain("#a");
    expect(res.data).toContain("Send");
    expect(res.data).not.toContain("#c");
  });

  it("returns a clean error for a missing selector instead of throwing", () => {
    const { document } = doc();
    const res = runNodeUiAction({ action: "ui_click", selector: "#nope" }, document as never);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/no element matches/);
  });

  it("rejects unknown actions and exposes the supported list", () => {
    const { document } = doc();
    expect(runNodeUiAction({ action: "ui_eval" }, document as never).ok).toBe(false);
    expect(NODE_UI_ACTIONS).toContain("ui_snapshot");
  });
});
