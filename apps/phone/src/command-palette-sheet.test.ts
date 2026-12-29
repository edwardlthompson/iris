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
    expect(openSheet).toHaveBeenCalledWith(
      expect.stringContaining("Commands"),
      expect.objectContaining({ key: "cmd-palette", redraw: expect.any(Function) }),
    );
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

  it("renders Settings-style emoji group cards at root and flattens search results", () => {
    let onInput: (() => void) | undefined;
    api.get("#cmdPalIn").addEventListener.mockImplementation((ev: string, fn: () => void) => {
      if (ev === "input") onInput = fn;
    });
    openCommandPalette([
      {
        label: "Planner / Executor models",
        group: "Execution & Performance",
        desc: "Pick models",
        run: vi.fn(),
      },
      {
        label: "Git Worktrees",
        group: "Workspace & Sharing",
        desc: "Switch worktree",
        run: vi.fn(),
      },
    ]);
    const rootHtml = String(vi.mocked(openSheet).mock.calls[0]?.[0] ?? "");
    expect(rootHtml).toContain('data-cmd-group="Execution & Performance"');
    expect(rootHtml).toContain("⚡");
    expect(rootHtml).toContain("🛠️");
    api.get("#cmdPalIn").value = "worktree";
    onInput?.();
    expect(api.get("#cmdPalList").innerHTML).toContain("Git Worktrees");
    expect(api.get("#cmdPalList").innerHTML).toContain("🌳");
  });

  it("pushes a distinct sheet level key for a group submenu so Back returns to root", () => {
    let onGroupClick: (() => void) | undefined;
    const fakeBtn = {
      getAttribute: () => "Workspace & Sharing",
      addEventListener: (_ev: string, fn: () => void) => {
        onGroupClick = fn;
      },
    };
    api.get("#cmdPalList").querySelectorAll = (sel: string) =>
      sel === "[data-cmd-group]" ? ([fakeBtn] as unknown as FakeEl[]) : [];
    openCommandPalette([
      { label: "Git Worktrees", group: "Workspace & Sharing", desc: "Switch", run: vi.fn() },
    ]);
    const rootCall = vi.mocked(openSheet).mock.calls[0];
    expect(rootCall?.[1]).toEqual(expect.objectContaining({ key: "cmd-palette" }));
    onGroupClick?.();
    const subCall = vi.mocked(openSheet).mock.calls[1];
    expect(subCall?.[1]).toEqual(
      expect.objectContaining({ key: "cmd-palette:Workspace & Sharing" }),
    );
    // Running the root redraw resets back to the group list.
    (rootCall?.[1] as { redraw?: () => void })?.redraw?.();
    const backCall = vi.mocked(openSheet).mock.calls[2];
    expect(backCall?.[1]).toEqual(expect.objectContaining({ key: "cmd-palette" }));
    expect(String(backCall?.[0])).toContain("Workspace & Sharing");
  });
});
