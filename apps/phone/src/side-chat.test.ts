import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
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

  it("puts Files beside the chat when toggled from the Bots tab, never Bots or Images", () => {
    shell.setMode("bots");
    shell.toggleDual();
    expect(shell.getMode()).toEqual({ mode: "pane", side: "files", dual: true });
    expect(body.classes.has("dual-bots")).toBe(false);
    expect(body.classes.has("bots-only")).toBe(false);
    expect(els.chatView.classes.has("active")).toBe(true);
    expect(els.paneView.classes.has("active")).toBe(true);
    expect(els.botsView.classes.has("active")).toBe(false);
    expect(els.tabChat.classes.has("on")).toBe(true);
    expect(els.tabFiles.classes.has("on")).toBe(true);
    expect(els.tabBots.classes.has("on")).toBe(false);
    shell.toggleDual();
    expect(shell.getMode().mode).toBe("bots");
  });

  it("never lets setMode('pane', { side: 'bots' }) put Bots in the second column", () => {
    shell.setMode("pane", { side: "bots" });
    expect(shell.getMode()).toEqual({ mode: "pane", side: "files", dual: true });
    expect(els.paneView.classes.has("active")).toBe(true);
    expect(els.botsView.classes.has("active")).toBe(false);
  });

  it("comes back to Code in dual pane after Bots or Images when dual pane was on", () => {
    shell.setMode("chat");
    shell.toggleDual();
    shell.setMode("bots");
    shell.openCode();
    expect(shell.getMode()).toEqual({ mode: "pane", side: "files", dual: true });
    expect(els.botsView.classes.has("active")).toBe(false);
    shell.setMode("images");
    shell.openCode();
    expect(shell.getMode().mode).toBe("pane");
    shell.toggleDual();
    expect(shell.getMode().mode).toBe("images");
    shell.openCode();
    expect(shell.getMode().mode).toBe("chat");
  });

  it("comes back to single Code after Bots or Images when dual pane was turned off", () => {
    shell.setMode("chat");
    shell.toggleDual();
    shell.toggleDual();
    shell.setMode("bots");
    shell.openCode();
    expect(shell.getMode().mode).toBe("chat");
  });

  it("opens Code single when Files was only opened by the app, not by the dual pane button", () => {
    shell.setMode("chat");
    shell.showFiles();
    expect(shell.getMode().dual).toBe(true);
    shell.setMode("bots");
    shell.openCode();
    expect(shell.getMode().mode).toBe("chat");
  });

  it("remembers dual pane for Code across a reload, both on and off", async () => {
    // A reload re-reads the saved flags. Re-import shell.js so the module starts from storage, as the phone does.
    shell.setMode("chat");
    shell.toggleDual();
    vi.resetModules();
    const onAfterReload = (await import("../www/shell.js")) as unknown as Shell;
    onAfterReload.setMode("bots");
    onAfterReload.openCode();
    expect(onAfterReload.getMode().mode).toBe("pane");

    // Turn it off from dual pane: the saved flag must go to "0" so the next reload stays single.
    onAfterReload.toggleDual();
    vi.resetModules();
    const offAfterReload = (await import("../www/shell.js")) as unknown as Shell;
    offAfterReload.setMode("bots");
    offAfterReload.openCode();
    expect(offAfterReload.getMode().mode).toBe("chat");
  });

  it("sits in the chat top bar with an icon and a landscape title, not in the header", () => {
    const html = read("index.html");
    const header = html.slice(html.indexOf("<header>"), html.indexOf("</header>"));
    expect(header).not.toContain('id="tabPane"');
    const chatTop = html.slice(html.indexOf('id="chatTop"'), html.indexOf('id="quickMenu"'));
    expect(chatTop).toContain('id="tabPane"');
    expect(chatTop).toContain('id="chatTopSetupBtn"');
    expect(chatTop).not.toContain("onclick=");
    const btn = html.slice(
      html.indexOf('id="tabPane"') - 40,
      html.indexOf("</button>", html.indexOf('id="tabPane"')),
    );
    expect(btn).toMatch(/class="iconTitleBtn paneToggle"/);
    expect(btn).toMatch(/class="itLabel">Dual pane</);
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
    // The reply buttons are drawn in bots-thread-html.js; bots-tab.js handles the tap.
    expect(read("bots-thread-html.js")).toMatch(/data-bt="share"/);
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

  it("keeps every chip in the pin menu, and the pin button visible, in every orientation", () => {
    const menu = node("menu");
    const btn = node("btn");
    const chips = node("chips");
    btn.hidden = true;
    placeQuickChips({ chips, menu, btn } as never);
    expect(chips.parentNode).toBe(menu);
    expect(btn.hidden).toBe(false);
  });

  it("never passes a composer row or a landscape switch, so no chips land in the message box", () => {
    const boot = read("boot.js");
    const start = boot.indexOf("placeQuickChips({");
    const call = boot.slice(start, boot.indexOf("});", start));
    expect(call).not.toMatch(/\brow:|\blandscape:|\bclose:/);
    expect(read("index.html")).not.toContain('id="composerChips"');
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
