import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real openSheet (www/shell.js) fills #sheet with the html and returns nothing.
vi.mock("../www/shell.js", () => ({ openSheet: vi.fn(() => undefined), closeSheet: vi.fn() }));

import { openSheet } from "../www/shell.js";
import { deliverCodeIntelResult, showCodeIntelSheet } from "../www/code-intel-sheet.js";

const INPUTS = ["#ciPath", "#ciLine", "#ciCol", "#ciName", "#ciFix"];
const RENAME_PREVIEW = '[data-ci="rename_preview"]';
const RENAME_APPLY = '[data-ci="rename_apply"]';
const LIST = '[data-ci="code_actions"]';
const FIX_PREVIEW = '[data-ci="fix_preview"]';
const FIX_APPLY = '[data-ci="fix_apply"]';
const FIX_TEXT = 'Would apply fix 2: Add import from "./util"\nsrc/main.ts ×1 (1 edit(s))';
const RENAME_TEXT =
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

describe("code-intelligence sheet: code actions", () => {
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

  const fill = (path: string, line: string, col: string, name = "", fix = "") => {
    api.get("#ciPath").value = path;
    api.get("#ciLine").value = line;
    api.get("#ciCol").value = col;
    api.get("#ciName").value = name;
    api.get("#ciFix").value = fix;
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

  it("opens with Apply fix disabled, a fix-number field and the three code-action buttons", () => {
    showCodeIntelSheet({ send });
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toContain('id="ciFix"');
    expect(html).toContain('data-ci="code_actions"');
    expect(html).toContain('data-ci="fix_preview"');
    expect(html).toContain('data-ci="fix_apply" disabled');
  });

  it("Code actions asks for the list, even when a fix number is typed", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/main.ts", "1", "20", "", "2");
    clickOf(LIST);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "code_actions",
        index: 0,
        apply: false,
        line: 1,
        column: 20,
      }),
    );
  });

  it("Preview fix needs a fix number, and says so without sending anything", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/main.ts", "1", "20", "", "");
    clickOf(FIX_PREVIEW);
    expect(send).not.toHaveBeenCalled();
    expect(api.get("#ciOut").textContent).toBe(
      "Enter a fix number from the list. Tap Code actions to see the list.",
    );
  });

  it("Preview fix sends the typed fix number with apply off", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/main.ts", "1", "20", "", "2");
    clickOf(FIX_PREVIEW);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "code_actions", index: 2, apply: false }),
    );
  });

  it("Apply fix stays off until the preview of that fix comes back, then sends it with the title shown", () => {
    showCodeIntelSheet({ send });
    // The sheet's HTML starts with Apply fix disabled; the fake sheet does not parse HTML, so set it here.
    api.get(FIX_APPLY).disabled = true;
    fill("packages/host/src/main.ts", "1", "20", "", "2");
    clickOf(FIX_PREVIEW);
    expect(api.get(FIX_APPLY).disabled).toBe(true);
    deliverCodeIntelResult({ text: FIX_TEXT });
    expect(api.get(FIX_APPLY).disabled).toBe(false);
    clickOf(FIX_APPLY);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "code_actions",
        index: 2,
        apply: true,
        expect: 'Add import from "./util"',
      }),
    );
  });

  it("changing the fix number turns Apply fix off, and Apply then asks for a new preview", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/main.ts", "1", "20", "", "2");
    clickOf(FIX_PREVIEW);
    deliverCodeIntelResult({ text: FIX_TEXT });
    expect(api.get(FIX_APPLY).disabled).toBe(false);
    api.get("#ciFix").value = "3";
    inputOf("#ciFix");
    expect(api.get(FIX_APPLY).disabled).toBe(true);
    clickOf(FIX_APPLY);
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ apply: true }));
    expect(api.get("#ciOut").textContent).toBe(
      "Preview this fix first. The file, position or fix number changed.",
    );
  });

  it("a list, an error or an applied fix turns Apply fix back off", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/main.ts", "1", "20", "", "2");
    clickOf(FIX_PREVIEW);
    deliverCodeIntelResult({ text: FIX_TEXT });
    expect(api.get(FIX_APPLY).disabled).toBe(false);
    deliverCodeIntelResult({
      text: "Code actions at packages/host/src/main.ts:1:20 (2):\n1. Add import\n2. Declare",
    });
    expect(api.get(FIX_APPLY).disabled).toBe(true);
    clickOf(FIX_PREVIEW);
    deliverCodeIntelResult({ text: FIX_TEXT });
    deliverCodeIntelResult({
      text: 'Applied fix 2: Add import from "./util" in 1 file(s) (1 edit(s)).',
    });
    expect(api.get(FIX_APPLY).disabled).toBe(true);
  });

  it("a rename preview does not switch on Apply fix, and a fix preview does not switch on Apply rename", () => {
    showCodeIntelSheet({ send });
    fill("packages/host/src/main.ts", "1", "20", "hello_user", "2");
    clickOf(RENAME_PREVIEW);
    deliverCodeIntelResult({ text: RENAME_TEXT });
    expect(api.get(RENAME_APPLY).disabled).toBe(false);
    expect(api.get(FIX_APPLY).disabled).toBe(true);
    clickOf(FIX_PREVIEW);
    deliverCodeIntelResult({ text: FIX_TEXT });
    expect(api.get(FIX_APPLY).disabled).toBe(false);
    expect(api.get(RENAME_APPLY).disabled).toBe(true);
  });
});
