import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real openSheet (www/shell.js) fills #sheet with the html and returns nothing.
vi.mock("../www/shell.js", () => ({ openSheet: vi.fn(() => undefined), closeSheet: vi.fn() }));

import { openSheet } from "../www/shell.js";
import { deliverCodeIntelResult, showCodeIntelSheet } from "../www/code-intel-sheet.js";

const INPUTS = ["#ciPath", "#ciLine", "#ciCol", "#ciName"];
const HOVER = '[data-ci="hover"]';
const DEFINITION = '[data-ci="go_to_definition"]';
const PREVIEW = '[data-ci="rename_preview"]';
const APPLY = '[data-ci="rename_apply"]';
const PREVIEW_TEXT =
  "Would rename to hello_user across 2 file(s) (3 occurrence(s)):\npkg-a/use.ts x2";

type FakeEl = {
  value: string;
  textContent: string;
  innerHTML: string;
  disabled: boolean;
  style: { opacity: string };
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
      style: { opacity: "" },
      addEventListener: vi.fn(),
      focus: vi.fn(),
      querySelector: (s) => get(s),
      querySelectorAll: (s) => (s === "input" ? INPUTS.map((id) => get(id)) : []),
    };
    byId.set(sel, el);
    return el;
  };
  return { sheet: get("#sheet-root"), get };
}

describe("code-intelligence sheet", () => {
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

  const fill = (path: string, line: string, col: string, name = "") => {
    api.get("#ciPath").value = path;
    api.get("#ciLine").value = line;
    api.get("#ciCol").value = col;
    api.get("#ciName").value = name;
  };
  const clickOf = (sel: string) => {
    const call = api.get(sel).addEventListener.mock.calls.find(([ev]) => ev === "click");
    if (!call) throw new Error(`no click handler on ${sel}`);
    (call[1] as () => void)();
  };
  const inputOf = (sel: string) => {
    const call = api.get(sel).addEventListener.mock.calls.find(([ev]) => ev === "input");
    if (!call) throw new Error(`no input handler on ${sel}`);
    (call[1] as () => void)();
  };

  it("opens with Apply rename disabled and the four fields", () => {
    showCodeIntelSheet({ send });
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toContain('id="ciPath"');
    expect(html).toContain('data-ci="rename_apply" disabled');
  });

  it("does not throw when openSheet returns nothing, and wires each button", () => {
    expect(() => showCodeIntelSheet({ send })).not.toThrow();
    for (const sel of [HOVER, DEFINITION, PREVIEW, APPLY]) {
      expect(api.get(sel).addEventListener).toHaveBeenCalledWith("click", expect.any(Function));
    }
  });

  it("hover sends a read-only lsp_query for the typed position", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/pool-lsp.ts", "10", "13");
    clickOf(HOVER);
    expect(send).toHaveBeenCalledWith({
      type: "lsp_query",
      action: "hover",
      path: "packages/host/src/pool-lsp.ts",
      line: 10,
      column: 13,
      apply: false,
    });
    expect(api.get("#ciOut").textContent).toBe("Working…");
  });

  it("definition sends its own action for the typed position", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/control-code-intel.ts", "1", "27");
    clickOf(DEFINITION);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ action: "go_to_definition", line: 1, column: 27 }),
    );
  });

  it("shows the validation message and sends nothing for a bad position", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/pool-lsp.ts", "0", "13");
    clickOf(HOVER);
    expect(send).not.toHaveBeenCalled();
    expect(api.get("#ciOut").textContent).toBe("Line and column must be whole numbers from 1.");
  });

  it("enables Apply only after the preview for that rename comes back", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/pool-lsp.ts", "10", "13", "hello_user");
    clickOf(PREVIEW);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "rename_symbol", apply: false, newName: "hello_user" }),
    );
    deliverCodeIntelResult({ text: PREVIEW_TEXT });
    expect(api.get(APPLY).disabled).toBe(false);
  });

  it("apply sends the previewed rename with apply set to true", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/pool-lsp.ts", "10", "13", "hello_user");
    clickOf(PREVIEW);
    deliverCodeIntelResult({ text: PREVIEW_TEXT });
    clickOf(APPLY);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "rename_symbol", apply: true, newName: "hello_user" }),
    );
  });

  it("apply refuses when the name changed after the preview", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/pool-lsp.ts", "10", "13", "hello_user");
    clickOf(PREVIEW);
    deliverCodeIntelResult({ text: PREVIEW_TEXT });
    api.get("#ciName").value = "other_name";
    clickOf(APPLY);
    expect(send).not.toHaveBeenLastCalledWith(expect.objectContaining({ apply: true }));
    expect(api.get("#ciOut").textContent).toBe(
      "Preview this rename first. The file, position or name changed.",
    );
  });

  it("editing a field turns Apply back off until the preview runs again", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/pool-lsp.ts", "10", "13", "hello_user");
    clickOf(PREVIEW);
    deliverCodeIntelResult({ text: PREVIEW_TEXT });
    expect(api.get(APPLY).disabled).toBe(false);
    inputOf("#ciName");
    expect(api.get(APPLY).disabled).toBe(true);
  });

  it("the result box wraps long text instead of running off the sheet", () => {
    showCodeIntelSheet({ send });
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toContain('id="ciOut"');
    expect(html).toContain("white-space:pre-wrap");
  });

  it("Apply looks disabled until a preview comes back", () => {
    showCodeIntelSheet({ send });
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toContain('style="margin:0;opacity:.45" data-ci="rename_apply" disabled');
    fill("packages/host/src/pool-lsp.ts", "10", "13", "hello_user");
    clickOf(PREVIEW);
    deliverCodeIntelResult({ text: PREVIEW_TEXT });
    expect(api.get(APPLY).style.opacity).toBe("");
    inputOf("#ciName");
    expect(api.get(APPLY).style.opacity).toBe("0.45");
  });

  it("the path field uses the URL keyboard, so the phone does not add spaces around dots", () => {
    showCodeIntelSheet({ send });
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toMatch(/id="ciPath"[^>]*inputmode="url"/);
  });
});
