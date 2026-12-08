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
    expect(shell).toMatch(/ev\.key === "Escape" && sheetOpen\) closeSheet\(\)/);
    expect(shell).toMatch(/window\.irisBack/);
  });
});
