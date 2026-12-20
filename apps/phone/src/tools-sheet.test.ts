import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real openSheet (www/shell.js) fills #sheet with the html and returns nothing.
vi.mock("../www/shell.js", () => ({ openSheet: vi.fn(() => undefined), closeSheet: vi.fn() }));

import { openSheet } from "../www/shell.js";
import { TOOL_ACTIONS } from "../www/tools-model.js";
import { deliverToolResult, showToolsSheet } from "../www/tools-sheet.js";

const RUN = '[data-tool="run"]';
const APPLY = '[data-tool="apply"]';
const PREVIEW_TEXT =
  "Preview: 1 call(s) to console.log in a.ts would become logger.info. Run again with apply true to write them.";

type FakeEl = {
  value: string;
  textContent: string;
  innerHTML: string;
  disabled: boolean;
  style: { opacity: string; display: string };
  addEventListener: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
  querySelector: (sel: string) => FakeEl;
  querySelectorAll: (sel: string) => FakeEl[];
};

/** A stand-in for #sheet: every selector returns the same stub element each time it is asked for. */
function fakeSheet() {
  const byId = new Map<string, FakeEl>();
  const get = (sel: string): FakeEl => {
    const hit = byId.get(sel);
    if (hit) return hit;
    const el: FakeEl = {
      value: "",
      textContent: "",
      innerHTML: "",
      disabled: false,
      style: { opacity: "", display: "" },
      addEventListener: vi.fn(),
      focus: vi.fn(),
      querySelector: (s) => get(s),
      querySelectorAll: () => [],
    };
    byId.set(sel, el);
    return el;
  };
  return { sheet: get("#sheet-root"), get };
}

describe("repo tools sheet", () => {
  let api: ReturnType<typeof fakeSheet>;
  let send: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    api = fakeSheet();
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "sheet" ? api.sheet : null),
    });
    vi.mocked(openSheet).mockClear();
    send = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Picks an action and fills the fields the test names; every other field is left empty. */
  const choose = (action: string, fields: Record<string, string> = {}) => {
    api.get("#toolAction").value = action;
    const ids: Record<string, string> = {
      path: "#toolPath",
      comparePath: "#toolComparePath",
      cell: "#toolCell",
      cellType: "#toolCellType",
      query: "#toolQuery",
      callee: "#toolCallee",
      replacement: "#toolReplacement",
      source: "#toolSource",
    };
    for (const [key, sel] of Object.entries(ids)) api.get(sel).value = fields[key] ?? "";
  };
  const clickOf = (sel: string) => {
    const call = api.get(sel).addEventListener.mock.calls.find(([ev]) => ev === "click");
    if (!call) throw new Error(`no click handler on ${sel}`);
    (call[1] as () => void)();
  };
  const changeOf = (sel: string) => {
    const call = api
      .get(sel)
      .addEventListener.mock.calls.find(([ev]) => ev === "change" || ev === "input");
    if (!call) throw new Error(`no change handler on ${sel}`);
    (call[1] as () => void)();
  };

  it("opens with every action in the picker and with Apply disabled", () => {
    showToolsSheet({ send });
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toContain('id="toolAction"');
    for (const action of TOOL_ACTIONS) expect(html).toContain(`value="${action}"`);
    expect(html).toContain('data-tool="apply" disabled');
  });

  it("runs a repo map with no fields and shows Working while it waits", () => {
    showToolsSheet({ send });
    choose("repo_map");
    clickOf(RUN);
    expect(send).toHaveBeenCalledWith({ type: "tool_query", action: "repo_map" });
    expect(api.get("#toolOut").textContent).toBe("Working…");
  });

  it("shows the reason and sends nothing when the form is not valid", () => {
    showToolsSheet({ send });
    choose("notebook_read", { path: "notes.txt" });
    clickOf(RUN);
    expect(send).not.toHaveBeenCalled();
    expect(api.get("#toolOut").textContent).toBe("Enter a notebook path ending in .ipynb.");
  });

  it("shows only the fields the chosen action uses", () => {
    showToolsSheet({ send });
    choose("semantic_search");
    changeOf("#toolAction");
    expect(api.get("#toolQuery").style.display).toBe("");
    expect(api.get("#toolPath").style.display).toBe("none");
    expect(api.get("#toolCallee").style.display).toBe("none");
  });

  it("asks before deleting a cell, and sends the delete only when the owner confirms", () => {
    showToolsSheet({ send });
    choose("notebook_delete_cell", { path: "a.ipynb", cell: "3" });
    vi.stubGlobal(
      "confirm",
      vi.fn(() => false),
    );
    clickOf(RUN);
    expect(send).not.toHaveBeenCalled();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    clickOf(RUN);
    expect(send).toHaveBeenCalledWith({
      type: "tool_query",
      action: "notebook_delete_cell",
      path: "a.ipynb",
      cellIndex: 3,
    });
  });

  it("shows the host's reply in the output box", () => {
    showToolsSheet({ send });
    deliverToolResult({ type: "tool_query_result", text: "Updated cell 0 in a.ipynb." });
    expect(api.get("#toolOut").textContent).toBe("Updated cell 0 in a.ipynb.");
  });

  it("enables Apply only after a preview of the same rewrite, and locks it again when a field changes", () => {
    showToolsSheet({ send });
    choose("ast_preview", { path: "a.ts", callee: "console.log", replacement: "logger.info" });
    clickOf(RUN);
    expect(api.get(APPLY).disabled).toBe(true);
    deliverToolResult({ type: "tool_query_result", text: PREVIEW_TEXT });
    expect(api.get(APPLY).disabled).toBe(false);
    api.get("#toolReplacement").value = "logger.warn";
    changeOf("#toolReplacement");
    expect(api.get(APPLY).disabled).toBe(true);
  });

  it("sends the apply for the previewed rewrite, and only then", () => {
    showToolsSheet({ send });
    choose("ast_preview", { path: "a.ts", callee: "console.log", replacement: "logger.info" });
    clickOf(RUN);
    deliverToolResult({ type: "tool_query_result", text: PREVIEW_TEXT });
    clickOf(APPLY);
    expect(send).toHaveBeenLastCalledWith({
      type: "tool_query",
      action: "ast_apply",
      path: "a.ts",
      callee: "console.log",
      replacement: "logger.info",
    });
  });
});
