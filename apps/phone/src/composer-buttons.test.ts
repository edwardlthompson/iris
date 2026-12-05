import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHAT_MODES } from "../www/plan-mode.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const html = readFileSync(join(www, "index.html"), "utf8");
const css = readFileSync(join(www, "css", "remote-a.css"), "utf8");

/** The declarations of the first rule whose selector is exactly `selector`. */
function declarationsOf(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return "";
  return css.slice(start, css.indexOf("}", start));
}

describe("composer action row (Sprint 35, row 71)", () => {
  const actions = html.slice(html.indexOf('<div class="composer-actions">'));

  it("puts the microphone in the action row, right of the sliders and before Send", () => {
    const dictate = actions.indexOf('id="dictate"');
    expect(dictate).toBeGreaterThan(-1);
    expect(dictate).toBeGreaterThan(actions.indexOf('id="sendMode"'));
    expect(dictate).toBeLessThan(actions.indexOf('id="send"'));
  });

  it("no longer draws the microphone beside the text box", () => {
    const box = html.slice(0, html.indexOf('<div class="composer-actions">'));
    expect(box).not.toContain('id="dictate"');
  });

  it("keeps the #dictate id, so desktop dictation still binds", () => {
    expect(html.match(/id="dictate"/g)?.length).toBe(1);
  });

  it("sizes every action button at 44 by 44 px", () => {
    expect(css).toMatch(/\.composer-actions > button \{[^}]*width:\s*44px[^}]*height:\s*44px/);
    expect(declarationsOf("#send")).toMatch(/height:\s*44px/);
  });

  it("leaves a 6 px gap between the usage dials and the composer panel", () => {
    expect(declarationsOf("#composerDock")).toMatch(/margin-top:\s*6px/);
  });
});

describe("composer icons under the message box show their titles in landscape only", () => {
  const labelled = ["composerNewChat", "img", "sendMode", "planModeBtn", "dictate"];
  const cssB = readFileSync(join(www, "css", "remote-b.css"), "utf8");
  const boot = readFileSync(join(www, "boot.js"), "utf8");

  it("gives each icon button the shared icon-first class and a title span", () => {
    for (const id of labelled) {
      const at = html.indexOf(`id="${id}"`);
      expect(at, id).toBeGreaterThan(-1);
      const button = html.slice(at, html.indexOf("</button>", at));
      expect(button, id).toMatch(/class="[^"]*\biconTitleBtn\b/);
      expect(button, id).toMatch(/<span class="itLabel">[A-Za-z ]+<\/span>/);
    }
  });

  it("hides the titles in portrait with the shared rule, and widens the buttons only in landscape", () => {
    expect(cssB).toMatch(
      /@media \(orientation: portrait\) \{\s*\.iconTitleBtn \.itLabel \{ display: none; \}/,
    );
    expect(css).toMatch(
      /@media \(orientation: landscape\) \{\s*\.composer-actions > button\.iconTitleBtn \{[^}]*width:\s*auto/,
    );
    expect(declarationsOf(".composer-actions > button")).toMatch(/width:\s*44px/);
  });

  it("keeps the send-mode title in step with Queue or Steer", () => {
    expect(boot).toContain('btn.querySelector(".itLabel")');
  });
});

describe("every composer action has one look (row 71)", () => {
  const cssBots = readFileSync(join(www, "css", "bots-tab.css"), "utf8");
  const planMode = readFileSync(join(www, "plan-mode.js"), "utf8");

  it("gives every action button the same surface, border, radius and icon colour", () => {
    const shared = declarationsOf(".composer-actions > button");
    expect(shared).toMatch(/background:\s*var\(--ctl/);
    expect(shared).toMatch(/border:\s*1px solid var\(--line/);
    expect(shared).toMatch(/border-radius:\s*8px/);
    expect(shared).toMatch(/color:\s*var\(--muted/);
  });

  it("does not recolour one button by its id, so New chat, Attach and Queue match the rest", () => {
    expect(declarationsOf("#composerNewChat")).not.toMatch(/color:/);
    expect(declarationsOf("#img")).toBe("");
    expect(declarationsOf("#sendMode")).toBe("");
  });

  it("shows an active mode with the shared link colour", () => {
    expect(declarationsOf(".composer-actions > button.on")).toMatch(/color:\s*var\(--link/);
  });

  it("draws the Agent button as an icon button like the others, not a text pill", () => {
    const at = html.indexOf('id="planModeBtn"');
    const button = html.slice(at, html.indexOf("</button>", at));
    expect(button).toMatch(/class="iconTitleBtn"/);
    expect(button).toMatch(/<svg /);
    expect(button).toMatch(/<span class="itLabel">Agent<\/span>/);
    expect(html).not.toMatch(/modePillBtn/);
    expect(cssBots).not.toMatch(/modePillBtn/);
  });

  it("gives every chat mode a stroke icon and the same icon-and-label markup", () => {
    for (const mode of CHAT_MODES) {
      expect(mode.glyph, mode.id).toMatch(/<(path|rect|circle)\b/);
    }
    expect(planMode).toContain("${m.glyph}");
    expect(planMode).toContain('<span class="itLabel">${m.label}</span>');
    expect(planMode).not.toContain("mpIcon");
  });
});
