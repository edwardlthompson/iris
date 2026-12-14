import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (rel: string) => readFileSync(join(www, rel), "utf8");

describe("the Pinned quick actions menu is gone from Coding Setup", () => {
  const html = read("index.html");

  it("draws no Pinned button, no menu and no saved-chip list", () => {
    expect(html).not.toContain('id="quickActionsBtn"');
    expect(html).not.toContain('id="quickMenu"');
    expect(html).not.toContain('id="quickChips"');
    expect(html).not.toContain("Pinned quick actions");
  });

  it("keeps the other chat shortcuts in the strip", () => {
    const strip = html.slice(html.indexOf('id="chatTabStrip"'), html.indexOf('id="chatUsagePill"'));
    for (const id of [
      "chatRepoBtn",
      "chatHistoryBtn",
      "chatRoutingBtn",
      "chatApprovalsBtn",
      "chatCondensedBtn",
    ]) {
      expect(strip).toContain(`id="${id}"`);
    }
  });

  it("removes the module, its boot wiring and its CSS", () => {
    expect(existsSync(join(www, "quick-menu.js"))).toBe(false);
    expect(read("boot.js")).not.toMatch(
      /quick-menu\.js|bindQuickMenu|placeQuickChips|quickActionsBtn|quickChipsCtl|bindQuickChips/,
    );
    expect(read("css/remote-b.css") + read("css/ux-elements.css")).not.toMatch(
      /#quickActionsBtn|\.quickMenu|#quickChips/,
    );
  });

  it("drops the module from the offline cache list, and keeps the failure-card module", () => {
    const sw = read("sw.js");
    expect(sw).not.toContain('"./quick-menu.js"');
    expect(sw).toContain('"./quick-chips.js"');
  });

  it("keeps only the failure-card helpers in quick-chips.js", () => {
    const chips = read("quick-chips.js");
    expect(chips).toMatch(/export function extractFailureSummary\(/);
    expect(chips).toMatch(/export function failureCardHtml\(/);
    expect(chips).not.toMatch(
      /bindQuickChips|loadRepoChips|saveRepoChip|removeRepoChip|quickChipsHtml|DEFAULT_CHIPS/,
    );
  });

  it("never draws chips above the message box", () => {
    const composer = html.slice(
      html.indexOf('id="composerPanel"'),
      html.indexOf('id="composerDock"'),
    );
    expect(composer).not.toContain('id="quickChips"');
    expect(composer).not.toContain('id="quickActionsBtn"');
    expect(html).not.toContain('id="composerChips"');
    expect(read("css/remote-b.css")).not.toContain(".composerChips");
  });
});

describe("icon-first chrome: icon only in portrait, icon and title in landscape", () => {
  const cssB = read("css/remote-b.css");
  const bots = read("css/bots-tab.css");
  const html = read("index.html");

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
    const at = html.indexOf('id="planModeBtn"');
    const button = html.slice(at, html.indexOf("</button>", at));
    expect(button).toMatch(/class="iconTitleBtn"/);
    expect(button).toMatch(/<span class="itLabel">Agent<\/span>/);
    expect(bots).not.toMatch(/\.modePillBtn/);
  });
});
