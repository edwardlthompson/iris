import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real openSheet (www/shell.js) fills #sheet with the html and returns nothing.
vi.mock("../www/shell.js", () => ({ openSheet: vi.fn(() => undefined), closeSheet: vi.fn() }));

import { openSheet } from "../www/shell.js";
import { openCommandPalette } from "../www/command-palette.js";

type FakeEl = {
  value: string;
  textContent: string;
  innerHTML: string;
  disabled: boolean;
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

describe("command palette opens on the sheet it just filled", () => {
  let api: ReturnType<typeof fakeSheet>;
  beforeEach(() => {
    api = fakeSheet();
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "sheet" ? api.sheet : null),
    });
    vi.mocked(openSheet).mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens without throwing when openSheet returns nothing, and binds the palette input", () => {
    expect(() => openCommandPalette([{ label: "Settings", run: vi.fn() }])).not.toThrow();
    expect(openSheet).toHaveBeenCalledWith(expect.stringContaining("Command Palette"));
    expect(api.get("#cmdPalIn").addEventListener).toHaveBeenCalledWith(
      "input",
      expect.any(Function),
    );
  });

  it("keeps the option list out of the setGuide class, which css/remote-a.css hides inside #sheet", () => {
    openCommandPalette([{ label: "Settings", run: vi.fn() }]);
    const html = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(html).toContain('id="cmdPalList"');
    expect(html).not.toContain("setGuide");
  });
});
