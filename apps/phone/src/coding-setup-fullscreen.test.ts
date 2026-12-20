import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const html = readFileSync(join(www, "index.html"), "utf8");
const cssA = readFileSync(join(www, "css", "remote-a.css"), "utf8");
const cssB = readFileSync(join(www, "css", "remote-b.css"), "utf8");

/** The declaration block of the first rule whose selector starts with `selector`. */
function ruleBody(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return "";
  return css.slice(at, css.indexOf("}", at));
}

describe("Coding Setup fills the screen", () => {
  const menu = ruleBody(cssA, ".chatSettingsMenu");

  it("covers the whole viewport instead of a small corner box", () => {
    expect(menu).toContain("inset: 0");
    expect(menu).toContain("max-width: none");
    expect(menu).toContain("max-height: none");
    expect(menu).not.toContain("bottom: 80px");
    expect(menu).not.toContain("max-width: 340px");
    expect(menu).not.toContain("75dvh");
  });

  it("keeps the content clear of the notch and home bar and still scrolls", () => {
    expect(menu).toContain("env(safe-area-inset-top)");
    expect(menu).toContain("env(safe-area-inset-bottom)");
    expect(menu).toContain("overflow-y: auto");
  });
});

describe("Coding Setup shows every shortcut without scrolling", () => {
  it("lets the shortcut strip wrap instead of clipping at 48px", () => {
    const strip = ruleBody(cssB, ".chatSettingsMenu #chatTabStrip");
    expect(strip).toContain("height: auto");
    expect(strip).toContain("flex-wrap: wrap");
    expect(strip).toContain("overflow: visible");
  });

  it("drops the inline strip style that would override the wrap and gap", () => {
    const tag = html.slice(
      html.indexOf('id="chatTabStrip"'),
      html.indexOf(">", html.indexOf('id="chatTabStrip"')),
    );
    expect(tag).not.toContain("style=");
  });

  it("shows button titles in every orientation inside the menu", () => {
    expect(cssB).toContain(
      ".chatSettingsMenu #chatTabStrip .iconTitleBtn .itLabel { display: inline; }",
    );
  });

  it("does not cap the skills list at 110px inside the menu", () => {
    expect(cssB).toMatch(/\.chatSettingsMenu #chatSkillsList \{ max-height: none !important;/);
  });
});

describe("Coding Setup closes before the sheet a shortcut opens", () => {
  const boot = readFileSync(join(www, "boot.js"), "utf8");

  it("closes the menu when Repo, History, Routing or Approvals is tapped", () => {
    for (const id of ["chatRepoBtn", "chatHistoryBtn", "chatRoutingBtn", "chatApprovalsBtn"]) {
      const at = boot.indexOf(`getElementById("${id}")`);
      expect(at).toBeGreaterThan(-1);
      expect(boot.slice(at, at + 200)).toContain("closeChatSettingsMenu();");
    }
  });

  it("shares one close routine with the Close button", () => {
    expect(boot).toContain('csmClose?.addEventListener("click", closeChatSettingsMenu);');
  });
});
