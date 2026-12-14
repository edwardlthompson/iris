import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { APP_VERSION, RELEASES_URL, UI_VERSION, VENMO_URL } from "../www/app-version.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const www = join(root, "apps", "phone", "www");
const read = (file: string) => readFileSync(join(www, file), "utf8");
const ui = read("update-ui.js");
const sheet = read("settings-sheet.js");
const boot = read("boot.js");

describe("version numbers", () => {
  it("keeps the UI number equal to the shell cache number", () => {
    expect(read("sw.js")).toContain(`const CACHE = "iris-shell-v${UI_VERSION}";`);
  });

  it("shows one UI number everywhere: shell chrome reads UI_VERSION instead of its own copy", () => {
    const shell = read("shell.js");
    expect(shell).toContain('import { UI_VERSION } from "./app-version.js";');
    expect(shell).toMatch(/export const UI_BUILD = UI_VERSION;/);
    expect(shell).not.toMatch(/UI_BUILD\s*=\s*\d/);
  });

  it("has no other hard-coded UI build number in the shipped UI", () => {
    const offenders = readdirSync(www)
      .filter((f) => f.endsWith(".js") && f !== "app-version.js")
      .filter(
        (f) =>
          /\b(?:UI_BUILD|UI_VERSION)\s*=\s*\d/.test(read(f)) || /`UI \d+`|"UI \d+"/.test(read(f)),
      );
    expect(offenders).toEqual([]);
  });

  it("is a plain version that release-please bumps", () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(read("app-version.js")).toMatch(/APP_VERSION = "[\d.]+"; \/\/ x-release-please-version/);
    const config = JSON.parse(readFileSync(join(root, "release-please-config.json"), "utf8"));
    expect(config.packages["."]["extra-files"]).toContain("apps/phone/www/app-version.js");
  });

  it("links to this repo's releases and the owner's Venmo", () => {
    expect(RELEASES_URL).toBe("https://github.com/edwardlthompson/iris/releases");
    expect(VENMO_URL).toMatch(/^https:\/\/venmo\.com\//);
  });
});

describe("Settings → About", () => {
  it("has an About row with the version, opening the About sheet", () => {
    expect(sheet).toContain('row("about", "About", aboutValue)');
    expect(sheet).toContain("about: onAbout,");
    expect(boot).toContain("showAboutSheet(updates, {");
    expect(boot).toContain("onReleaseWatch: setReleaseWatch");
    expect(ui).toContain("`v${APP_VERSION} · UI ${UI_VERSION}`");
  });

  it("shows the version, the UI number, the changelog and Venmo", () => {
    expect(ui).toContain('line("Version", APP_VERSION)');
    expect(ui).toContain('line("UI", String(UI_VERSION))');
    expect(ui).toContain("changelog: () => void openExternal(RELEASES_URL)");
    expect(ui).toContain("donate: () => void openExternal(VENMO_URL)");
  });
});

describe("launch prompts", () => {
  it("starts the updater when the app loads", () => {
    expect(boot).toContain("const updates = startUpdates();");
    expect(ui).toContain("checker.start();");
  });

  it("asks before installing: Install or Later, and no donate on the update prompt", () => {
    const prompt = ui.slice(
      ui.indexOf("export function updatePromptHtml"),
      ui.indexOf("export function showUpdatePrompt"),
    );
    expect(prompt).toContain('data-upd="install"');
    expect(prompt).toContain('data-upd="later"');
    expect(prompt).not.toMatch(/donate|venmo/i);
  });

  it("offers No Thanks and Donate after an update, with Donate opening Venmo", () => {
    const note = ui.slice(
      ui.indexOf("export function donateNoteHtml"),
      ui.indexOf("export function aboutHtml"),
    );
    expect(note).toContain(">No Thanks<");
    expect(note).toContain(">Donate<");
    expect(ui).toMatch(/donate: \(\) => \{\s*closeSheet\(\);\s*void openExternal\(VENMO_URL\);/);
  });

  it("cancels any pending donate note when Install is clicked", () => {
    const prompt = ui.slice(
      ui.indexOf("export function showUpdatePrompt"),
      ui.indexOf("export function donateNoteHtml"),
    );
    expect(prompt).toContain("donatePending = false;");
    expect(ui).toContain("storage?.getItem(KEYS.installing)");
  });

  it("shows an up-to-date thank-you dialog when Check for updates finds no newer version", () => {
    expect(ui).toContain("export const upToDateHtml = () =>");
    expect(ui).toContain("You're on the latest version");
    expect(ui).toContain("Thank you for using Iris!");
    expect(ui).toContain("showUpToDateDialog();");
  });

  it("precaches the updater files for the offline shell", () => {
    const sw = read("sw.js");
    for (const f of ["app-version.js", "update-model.js", "update-check.js", "update-ui.js"]) {
      expect(sw).toContain(`"./${f}"`);
    }
  });
});
