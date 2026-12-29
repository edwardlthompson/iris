// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { aboutHtml, setAboutReleaseWatch } from "../www/update-ui.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (file: string) => readFileSync(join(www, file), "utf8");

describe("Workspace briefing lives in Coding Setup", () => {
  it("Coding Setup holds the briefing button inside the menu alongside its header Close button", () => {
    const html = read("index.html");
    const menu = html.indexOf('id="chatSettingsMenu"');
    const menuEnd = html.indexOf('id="msg"', menu);
    const button = html.indexOf('id="codingBriefingBtn"');
    const close = html.indexOf('id="csmClose"');
    expect(menu).toBeGreaterThan(-1);
    expect(button).toBeGreaterThan(menu);
    expect(button).toBeLessThan(menuEnd);
    expect(close).toBeGreaterThan(menu);
    expect(close).toBeLessThan(menuEnd);
  });

  it("the button closes Coding Setup and asks the host for the briefing", () => {
    const boot = read("boot.js");
    expect(boot).toMatch(
      /getElementById\("codingBriefingBtn"\)\?\.addEventListener\("click", \(\) => \{\s*closeChatSettingsMenu\(\);\s*requestWorkspaceBriefing\(\);/,
    );
    expect(boot).toMatch(/type: "morning_briefing"/);
  });

  it("Settings no longer carries the briefing row", () => {
    const settings = read("settings-sheet.js");
    expect(settings).not.toMatch(/row\("briefing"/);
    expect(settings).not.toMatch(/Workspace briefing/);
  });
});

describe("Release watch lives in About", () => {
  it("About shows the switch beside the release numbers, in both states", () => {
    const off = aboutHtml({ watchOn: false });
    expect(off).toMatch(/data-upd="release-watch"[\s\S]*Off · tap to turn on/);
    const on = aboutHtml({ watchOn: true });
    expect(on).toMatch(/data-upd="release-watch"[\s\S]*On · tap to turn off/);
    // The switch comes after the version line, with the release numbers.
    expect(off.indexOf("Version")).toBeLessThan(off.indexOf("release-watch"));
  });

  it("About has no switch when it is not wired to the host", () => {
    expect(aboutHtml()).not.toMatch(/release-watch/);
  });

  it("Settings no longer carries the release watch row or its guide line", () => {
    const settings = read("settings-sheet.js");
    expect(settings).not.toMatch(/row\("release"/);
    expect(settings).not.toMatch(/Release watch/);
  });

  it("a host status update is safe with no About sheet open", () => {
    expect(() => setAboutReleaseWatch(true)).not.toThrow();
  });
});
