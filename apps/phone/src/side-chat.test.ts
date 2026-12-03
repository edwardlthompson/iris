import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { appendToDraft, sharedText } from "../www/bots-tab.js";
import { placeQuickChips } from "../www/quick-menu.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (name: string) => readFileSync(join(www, name), "utf8");

/** Just enough DOM for shell.js: class lists, attributes and getElementById. */
function fakeEl() {
  const classes = new Set<string>();
  const attrs: Record<string, string> = {};
  return {
    classes,
    attrs,
    title: "",
    classList: {
      toggle(c: string, on?: boolean) {
        const next = on === undefined ? !classes.has(c) : on;
        if (next) classes.add(c);
        else classes.delete(c);
        return next;
      },
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      contains: (c: string) => classes.has(c),
    },
    setAttribute(k: string, v: string) {
      attrs[k] = v;
    },
  };
}

type Shell = {
  setMode: (m: string, o?: { side?: string }) => void;
  toggleDual: () => void;
  showFiles: () => void;
  getMode: () => { mode: string; side: string; dual: boolean };
};

const els: Record<string, ReturnType<typeof fakeEl>> = {};
const body = fakeEl();
let shell: Shell;

beforeAll(async () => {
  for (const id of [
    "chatView",
    "paneView",
    "botsView",
    "tabChat",
    "tabPane",
    "tabFiles",
    "tabBots",
  ]) {
    els[id] = fakeEl();
  }
  const mem = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
    document: {
      body,
      getElementById: (id: string) => els[id] ?? null,
      querySelector: () => null,
      addEventListener: () => {},
    },
    window: { matchMedia: () => ({ matches: false }), addEventListener: () => {} },
  });
  shell = (await import("../www/shell.js")) as unknown as Shell;
});

describe("dual pane icon", () => {
  it("toggles the chat between single and dual pane, and back to the view it came from", () => {
    shell.setMode("chat");
    shell.toggleDual();
    expect(shell.getMode()).toEqual({ mode: "pane", side: "files", dual: true });
    expect(body.classes.has("dual-pane")).toBe(true);
    expect(els.tabPane.attrs["aria-pressed"]).toBe("true");
    expect(els.chatView.classes.has("active")).toBe(true);
    expect(els.paneView.classes.has("active")).toBe(true);
    shell.toggleDual();
    expect(shell.getMode().mode).toBe("chat");
    expect(body.classes.has("dual-pane")).toBe(false);
    expect(els.tabPane.attrs["aria-pressed"]).toBe("false");
  });

  it("puts Bots beside the chat when toggled from the Bots tab, so a side chat runs while the agent codes", () => {
    shell.setMode("bots");
    shell.toggleDual();
    expect(shell.getMode()).toEqual({ mode: "pane", side: "bots", dual: true });
    expect(body.classes.has("dual-bots")).toBe(true);
    // The coding chat and its composer stay: bots-only would hide the composer.
    expect(body.classes.has("bots-only")).toBe(false);
    expect(els.chatView.classes.has("active")).toBe(true);
    expect(els.botsView.classes.has("active")).toBe(true);
    expect(els.paneView.classes.has("active")).toBe(false);
    expect(els.tabChat.classes.has("on")).toBe(true);
    expect(els.tabBots.classes.has("on")).toBe(true);
    shell.toggleDual();
    expect(shell.getMode().mode).toBe("bots");
  });

  it("opening a file from a Bots side chat moves the side pane to Files", () => {
    shell.setMode("pane", { side: "bots" });
    shell.showFiles();
    expect(shell.getMode()).toEqual({ mode: "pane", side: "files", dual: true });
    expect(els.paneView.classes.has("active")).toBe(true);
    expect(els.botsView.classes.has("active")).toBe(false);
  });

  it("is an icon in the header, not a Dual pane tab title", () => {
    const html = read("index.html");
    expect(html).not.toMatch(/>Dual pane</);
    const btn = html.slice(
      html.indexOf('id="tabPane"') - 40,
      html.indexOf("</button>", html.indexOf('id="tabPane"')),
    );
    expect(btn).toMatch(/class="iconBtn paneToggle"/);
    expect(btn).toMatch(/aria-pressed="false"/);
    expect(btn).toMatch(/class="ptSingle"/);
    expect(btn).toMatch(/class="ptDual"/);
  });
});

describe("Share to chat", () => {
  it("shares the whole reply when nothing is selected", () => {
    expect(sharedText("  const x = 1;  ", null, null)).toBe("const x = 1;");
  });

  it("shares only the selected part when the selection is inside that reply", () => {
    const anchor = {};
    const msg = { contains: (n: unknown) => n === anchor };
    const sel = { isCollapsed: false, anchorNode: anchor, toString: () => " npm test " };
    expect(sharedText("Run npm test, then lint.", sel, msg)).toBe("npm test");
  });

  it("ignores a selection made somewhere else", () => {
    const msg = { contains: () => false };
    const sel = { isCollapsed: false, anchorNode: {}, toString: () => "other" };
    expect(sharedText("the reply", sel, msg)).toBe("the reply");
  });

  it("adds the shared text below the draft", () => {
    expect(appendToDraft("", "plan")).toBe("plan");
    expect(appendToDraft("Do this:\n", "step 1")).toBe("Do this:\n\nstep 1");
    expect(appendToDraft("keep", "   ")).toBe("keep");
  });

  it("puts a Share to chat button on bot replies and wires it to the coding chat", () => {
    const tab = read("bots-tab.js");
    expect(tab).toMatch(/data-bt="share"/);
    expect(tab).toMatch(/actions\.onShareToChat\?\.\(text\)/);
    const boot = read("boot.js");
    expect(boot).toMatch(/onShareToChat: \(text\) =>/);
    expect(boot).toMatch(/promptEl\.value = appendToDraft\(promptEl\.value, text\)/);
  });
});

describe("pinned chips placement", () => {
  function node(name: string) {
    const n: {
      name: string;
      hidden: boolean;
      parentNode: unknown;
      appendChild: (c: { parentNode: unknown }) => void;
    } = {
      name,
      hidden: false,
      parentNode: null,
      appendChild(c) {
        c.parentNode = n;
      },
    };
    return n;
  }

  it("shows every chip above the message box in landscape and keeps them in the pin menu in portrait", () => {
    const menu = node("menu");
    const row = node("row");
    const btn = node("btn");
    const chips = node("chips");
    chips.parentNode = menu;
    let onChange: () => void = () => {};
    let closed = 0;
    const landscape = {
      matches: true,
      addEventListener: (_t: string, fn: () => void) => {
        onChange = fn;
      },
    };
    placeQuickChips({ chips, menu, row, btn, close: () => closed++, landscape } as never);
    expect(chips.parentNode).toBe(row);
    expect(row.hidden).toBe(false);
    expect(btn.hidden).toBe(true);
    expect(closed).toBe(1);
    landscape.matches = false;
    onChange();
    expect(chips.parentNode).toBe(menu);
    expect(row.hidden).toBe(true);
    expect(btn.hidden).toBe(false);
  });

  it("has the composer chip row in the page", () => {
    const html = read("index.html");
    expect(html.indexOf('id="composerChips"')).toBeGreaterThan(html.indexOf('id="composerPanel"'));
    expect(html.indexOf('id="composerChips"')).toBeLessThan(html.indexOf('id="text"'));
  });
});

describe("agent mode picker", () => {
  it("stacks in one column in portrait and never pushes a column off screen", () => {
    const css = read("css/bots-tab.css");
    expect(css).toMatch(/grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(
      /@media \(orientation: portrait\) \{\s*\.modeMenu \{\s*grid-template-columns: minmax\(0, 1fr\);/,
    );
  });
});
