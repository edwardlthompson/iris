import { describe, expect, it } from "vitest";
import { createSheetLevels } from "../www/sheet-levels.js";

/** A page as the sheet would keep it: the HTML it drew and the handler it had. */
const page = (html: string) => () => ({ html, onclick: null });

describe("menu levels", () => {
  it("the first menu opens with nothing kept under it", () => {
    const levels = createSheetLevels();
    expect(levels.isOpen()).toBe(false);
    expect(levels.show({ key: "settings", redraw: () => {} }, { snapshot: page("") })).toBe("open");
    expect(levels.isOpen()).toBe(true);
    expect(levels.depth()).toBe(0);
  });

  it("a menu opened over another keeps the one underneath, for Back to return to", () => {
    const levels = createSheetLevels();
    const settings = () => {};
    levels.show({ key: "settings", redraw: settings }, { snapshot: page("SETTINGS") });
    expect(levels.show({ key: "theme", redraw: () => {} }, { snapshot: page("SETTINGS") })).toBe(
      "push",
    );
    expect(levels.depth()).toBe(1);
    expect(levels.back()).toMatchObject({ key: "settings", redraw: settings, html: "SETTINGS" });
    expect(levels.depth()).toBe(0);
  });

  it("Back steps down one level at a time, and the top menu has nothing under it", () => {
    const levels = createSheetLevels();
    levels.show({ key: "settings", redraw: () => {} }, { snapshot: page("") });
    levels.show({ key: "costs", redraw: () => {} }, { snapshot: page("S") });
    levels.show({ key: "leaderboard" }, { snapshot: page("C") });
    expect(levels.depth()).toBe(2);
    expect(levels.back()).toMatchObject({ key: "costs", html: "C" });
    expect(levels.back()).toMatchObject({ key: "settings", html: "S" });
    expect(levels.back()).toBeNull();
    // The top menu is still on screen; the caller closes it.
    expect(levels.isOpen()).toBe(true);
  });

  it("a redraw of the same menu replaces it and keeps the menus under it", () => {
    const levels = createSheetLevels();
    levels.show({ key: "settings" }, { snapshot: page("") });
    levels.show({ key: "approvals" }, { snapshot: page("") });
    expect(levels.show({ key: "approvals", redraw: () => {} }, { snapshot: page("X") })).toBe(
      "replace",
    );
    expect(levels.depth()).toBe(1);
    expect(levels.back()).toMatchObject({ key: "settings" });
  });

  it("drawing a menu again for Back never stacks it a second time", () => {
    const levels = createSheetLevels();
    levels.show({ key: "settings" }, { snapshot: page("") });
    levels.show({ key: "theme" }, { snapshot: page("") });
    const parent = levels.back();
    expect(levels.show({ key: "settings" }, { restoring: true, snapshot: page("") })).toBe(
      "replace",
    );
    expect(levels.depth()).toBe(0);
    expect(parent?.key).toBe("settings");
  });

  it("dismiss closes every menu at once, so the next menu opens fresh", () => {
    const levels = createSheetLevels();
    levels.show({ key: "settings" }, { snapshot: page("") });
    levels.show({ key: "costs" }, { snapshot: page("") });
    levels.dismiss();
    expect(levels.isOpen()).toBe(false);
    expect(levels.depth()).toBe(0);
    expect(levels.show({ key: "costs" }, { snapshot: page("") })).toBe("open");
    expect(levels.back()).toBeNull();
  });

  it("a menu with no key replaces another with no key, and opens over a keyed one", () => {
    const levels = createSheetLevels();
    levels.show({}, { snapshot: page("") });
    expect(levels.show({}, { snapshot: page("") })).toBe("replace");
    expect(levels.depth()).toBe(0);
    expect(levels.show({ key: "settings" }, { snapshot: page("") })).toBe("push");
    expect(levels.depth()).toBe(1);
  });
});
