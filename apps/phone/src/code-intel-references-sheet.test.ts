import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real openSheet (www/shell.js) fills #sheet with the html and returns nothing.
vi.mock("../www/shell.js", () => ({ openSheet: vi.fn(() => undefined), closeSheet: vi.fn() }));

import { openSheet } from "../www/shell.js";
import { deliverCodeIntelResult, showCodeIntelSheet } from "../www/code-intel-sheet.js";

const INPUTS = ["#ciPath", "#ciLine", "#ciCol", "#ciName", "#ciFix"];
const REFERENCES = '[data-ci="find_references"]';
const RENAME_APPLY = '[data-ci="rename_apply"]';
const FIX_APPLY = '[data-ci="fix_apply"]';
const LIST =
  'References at src/a.ts:2:5 (2):\nsrc/a.ts:2:5 export const a = hello();\nsrc/b.ts:1:10 import { hello } from "./a";';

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

describe("code-intelligence sheet: find references", () => {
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

  const fill = (path: string, line: string, col: string) => {
    api.get("#ciPath").value = path;
    api.get("#ciLine").value = line;
    api.get("#ciCol").value = col;
  };
  const clickOf = (sel: string) => {
    const call = api.get(sel).addEventListener.mock.calls.find(([ev]) => ev === "click");
    if (!call) throw new Error(`no click handler on ${sel}`);
    (call[1] as () => void)();
  };

  it("opens with a References button after Definition", () => {
    showCodeIntelSheet({ send });
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toContain('data-ci="go_to_definition">Definition</button>');
    expect(html).toContain('data-ci="find_references">References</button>');
  });

  it("sends a references query for the typed position, and never a write", () => {
    showCodeIntelSheet({ send });
    fill("src/a.ts", "2", "5");
    clickOf(REFERENCES);
    expect(send).toHaveBeenCalledWith({
      type: "lsp_query",
      action: "find_references",
      path: "src/a.ts",
      line: 2,
      column: 5,
      apply: false,
    });
  });

  it("shows the list and keeps both Apply buttons off", () => {
    showCodeIntelSheet({ send });
    fill("src/a.ts", "2", "5");
    clickOf(REFERENCES);
    deliverCodeIntelResult({ text: LIST });
    expect(api.get("#ciOut").textContent).toBe(LIST);
    expect(api.get(RENAME_APPLY).disabled).toBe(true);
    expect(api.get(FIX_APPLY).disabled).toBe(true);
  });
});
