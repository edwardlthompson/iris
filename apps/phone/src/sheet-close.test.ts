import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { closeButtonHtml, inDesktopShell } from "../www/close-button.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("the Close button", () => {
  it("is present in the PWA", () => {
    expect(closeButtonHtml({ native: false, desktop: false })).toBe(
      '<button type="button" class="opt" data-close>Close</button>',
    );
  });

  it("is present in the Android app", () => {
    expect(closeButtonHtml({ native: true, desktop: false })).toBe(
      '<button type="button" class="opt" data-close>Close</button>',
    );
  });

  it("is present in the desktop shell", () => {
    expect(closeButtonHtml({ native: false, desktop: true })).toBe(
      '<button type="button" class="opt" data-close>Close</button>',
    );
  });

  it("keeps the ladder's own class when it asks for one", () => {
    expect(closeButtonHtml({ native: false, desktop: false, cls: "lclose" })).toContain(
      'class="lclose"',
    );
  });

  it("detects the desktop shell the way boot.js does", () => {
    expect(inDesktopShell({ __TAURI_INTERNALS__: {} } as never)).toBe(true);
    expect(inDesktopShell({ location: { hostname: "tauri.localhost" } } as never)).toBe(true);
    expect(inDesktopShell({ location: { hostname: "phone.local" } } as never)).toBe(false);
  });

  it("no sheet hard-codes its Close button any more", () => {
    for (const file of [
      "settings-sheet.js",
      "tools-ui.js",
      "desktop-permissions.js",
      "shell.js",
      "ladder-view.js",
    ]) {
      const src = readFileSync(join(www, file), "utf8");
      expect(src, file).not.toMatch(/data-close>Close<\/button>/);
    }
  });

  it("keeps Esc and the Back hook, so the sheets still close without a button", () => {
    const shell = readFileSync(join(www, "shell.js"), "utf8");
    expect(shell).toMatch(/ev\.key === "Escape" && sheetOpen\) backSheet\(\)/);
    expect(shell).toMatch(/window\.irisBack/);
  });
});

describe("menu levels: Close, Back, Esc and the shade step down one level", () => {
  it("every way out of a menu steps back, and only the top menu closes the sheet", () => {
    const shell = readFileSync(join(www, "shell.js"), "utf8");
    expect(shell).toMatch(/export function backSheet\(\)/);
    expect(shell).toMatch(
      /window\.irisBack = \(\) => \{\s*if \(!sheetOpen\) return false;\s*backSheet\(\);/,
    );
    expect(shell).toMatch(/\$\("shade"\)\?\.addEventListener\("click", backSheet\)/);
    // The Close button's click stops at the sheet, so the menu's own handler does not step back a second time.
    expect(shell).toMatch(/ev\.stopPropagation\(\);\s*backSheet\(\);/);
    // The Android back step takes the entry; a menu still underneath keeps one.
    expect(shell).toMatch(/levels\.depth\(\) > 0/);
    // Finishing an action dismisses the whole stack.
    expect(shell).toMatch(/export function closeSheet\(\) \{\s*levels\.dismiss\(\);/);
  });

  it("each menu that opens over another gives its key, so Back can return to it", () => {
    const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
    for (const key of ["settings", "theme", "approvals", "send-mode"]) {
      expect(settings, key).toMatch(new RegExp(`key: "${key}"`));
    }
    const costs = readFileSync(join(www, "costs-sheet.js"), "utf8");
    expect(costs).toMatch(/\{ key: activeTab \}/);
    const about = readFileSync(join(www, "update-ui.js"), "utf8");
    expect(about).toMatch(/key: "about"/);
    const voices = readFileSync(join(www, "voice-engines-ui.js"), "utf8");
    expect(voices).toMatch(/key: "voices"/);
  });

  it("Voices opens over the menu rather than closing it first, so Back returns there", () => {
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(boot).toMatch(/onVoices: \(\) => voiceEngines\.open\(\)/);
  });
});
