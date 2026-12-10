import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bindQuickMenu } from "../www/quick-menu.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

type Handler = (ev: { target: unknown }) => void;

/** A minimal element: enough of the DOM for the menu's open, close and contains checks. */
function el(parts: { selectors?: string[]; children?: unknown[] } = {}) {
  const node = {
    hidden: true,
    attrs: {} as Record<string, string>,
    classes: new Set<string>(),
    children: parts.children ?? [],
    selectors: parts.selectors ?? [],
    setAttribute(k: string, v: string) {
      node.attrs[k] = v;
    },
    classList: {
      toggle(c: string, on?: boolean) {
        if (on) node.classes.add(c);
        else node.classes.delete(c);
      },
    },
    listeners: {} as Record<string, Handler>,
    addEventListener(type: string, fn: Handler) {
      node.listeners[type] = fn;
    },
    contains(t: unknown) {
      return t === node || node.children.includes(t);
    },
    closest(sel: string) {
      return node.selectors.includes(sel) ? node : null;
    },
  };
  return node;
}

function setup() {
  let docHandler: Handler | null = null;
  const doc = {
    addEventListener(_type: string, fn: Handler) {
      docHandler = fn;
    },
  };
  const btn = el();
  const pill = el({ selectors: [".qcPill"] });
  const remove = el({ selectors: [".qcPill", "[data-chip-rm],[data-chip-save]"] });
  const save = el({ selectors: [".qcPill", "[data-chip-rm],[data-chip-save]"] });
  const outside = el();
  const menu = el({ children: [pill, remove, save] });
  const ctl = bindQuickMenu(btn as never, menu as never, doc as never);
  return {
    btn,
    menu,
    ctl,
    tap: () => btn.listeners.click?.({ target: btn }),
    docClick: (target: unknown) => docHandler?.({ target }),
    pill,
    remove,
    save,
    outside,
  };
}

describe("the pinned quick actions menu", () => {
  it("starts closed, and the button says so", () => {
    const s = setup();
    expect(s.menu.hidden).toBe(true);
    expect(s.ctl.isOpen()).toBe(false);
  });

  it("opens from the pin button and reports it with aria-expanded", () => {
    const s = setup();
    s.tap();
    expect(s.menu.hidden).toBe(false);
    expect(s.btn.attrs["aria-expanded"]).toBe("true");
    expect(s.btn.classes.has("on")).toBe(true);
    s.tap();
    expect(s.menu.hidden).toBe(true);
    expect(s.btn.attrs["aria-expanded"]).toBe("false");
  });

  it("closes on a tap outside the menu and the button", () => {
    const s = setup();
    s.tap();
    s.docClick(s.outside);
    expect(s.menu.hidden).toBe(true);
  });

  it("stays open for taps inside the menu that are not on an action", () => {
    const s = setup();
    s.tap();
    s.docClick(s.menu);
    expect(s.menu.hidden).toBe(false);
  });

  it("closes when a pinned action runs", () => {
    const s = setup();
    s.tap();
    s.docClick(s.pill);
    expect(s.menu.hidden).toBe(true);
  });

  it("stays open for Remove and for Pin, so the change can be seen", () => {
    const s = setup();
    s.tap();
    s.docClick(s.remove);
    expect(s.menu.hidden).toBe(false);
    s.docClick(s.save);
    expect(s.menu.hidden).toBe(false);
  });
});

describe("the pinned quick actions live behind one icon button, not above the text box", () => {
  const html = readFileSync(join(www, "index.html"), "utf8");
  const composer = html.slice(
    html.indexOf('id="composerPanel"'),
    html.indexOf('id="composerDock"'),
  );

  it("keeps the saved chips inside the menu, which starts hidden", () => {
    const menu = html.slice(html.indexOf('id="quickMenu"'), html.indexOf('id="turnCapSlider"'));
    expect(menu).toMatch(/id="quickMenu"[^>]*hidden/);
    expect(menu).toContain('id="quickChips"');
  });

  it("draws the pin button at the end of the chat shortcut strip, after Approvals", () => {
    const strip = html.slice(html.indexOf('id="chatTabStrip"'), html.indexOf('id="quickMenu"'));
    const approvals = strip.indexOf('id="chatApprovalsBtn"');
    expect(approvals).toBeGreaterThan(-1);
    expect(strip.indexOf('id="quickActionsBtn"')).toBeGreaterThan(approvals);
    expect(html).toMatch(/id="quickActionsBtn"[\s\S]*?aria-controls="quickMenu"/);
  });

  it("hangs the menu under that strip, in the same block", () => {
    const strip = html.indexOf('id="chatTabStrip"');
    const menu = html.indexOf('id="quickMenu"');
    expect(strip).toBeGreaterThan(-1);
    expect(menu).toBeGreaterThan(strip);
    // No section break between the strip and its menu.
    expect(html.slice(strip, menu)).not.toContain("csmSection");
  });

  it("leaves the composer row alone: no pin button and no chips above the text box", () => {
    expect(composer).not.toContain('id="quickChips"');
    expect(composer).not.toContain('id="quickActionsBtn"');
  });

  it("draws no chip row above the text box in landscape either, and no CSS for one", () => {
    const cssB = readFileSync(join(www, "css", "remote-b.css"), "utf8");
    expect(html).not.toContain('id="composerChips"');
    expect(cssB).not.toContain(".composerChips");
  });
});

describe("icon-first chrome: icon only in portrait, icon and title in landscape", () => {
  const cssB = readFileSync(join(www, "css", "remote-b.css"), "utf8");
  const bots = readFileSync(join(www, "css", "bots-tab.css"), "utf8");
  const html = readFileSync(join(www, "index.html"), "utf8");

  it("gives each chat shortcut an icon and a title span", () => {
    const strip = html.slice(html.indexOf('id="chatTabStrip"'), html.indexOf('id="chatUsagePill"'));
    for (const id of ["chatRepoBtn", "chatHistoryBtn", "chatRoutingBtn", "chatApprovalsBtn"]) {
      const at = strip.indexOf(`id="${id}"`);
      const next = strip.indexOf("</button>", at);
      const button = strip.slice(at, next);
      expect(button).toContain("<svg");
      expect(button).toMatch(/class="itLabel">[A-Za-z]+</);
      expect(button).toMatch(/aria-label="[A-Za-z]+"/);
    }
  });

  it("hides the titles in portrait and shows them in landscape", () => {
    expect(cssB).toMatch(
      /@media \(orientation: portrait\) \{\s*\.iconTitleBtn \.itLabel \{ display: none; \}/,
    );
    expect(cssB).not.toMatch(/@media \(orientation: landscape\) \{[^}]*\.itLabel/);
  });

  it("uses the same rule for the mode button: icon in portrait, icon and name in landscape", () => {
    const html = readFileSync(join(www, "index.html"), "utf8");
    const at = html.indexOf('id="planModeBtn"');
    const button = html.slice(at, html.indexOf("</button>", at));
    expect(button).toMatch(/class="iconTitleBtn"/);
    expect(button).toMatch(/<span class="itLabel">Agent<\/span>/);
    expect(bots).not.toMatch(/\.modePillBtn/);
  });
});
