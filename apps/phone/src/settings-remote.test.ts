import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, afterEach } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
import { remoteAccessRow, vpnNotice } from "../www/onboarding-state.js";
import { nativeVpnActive } from "../www/native-link.js";

describe("the Settings row for Remote access (Sprint 26, row 23)", () => {
  it("shows checking until the host has said what remote access is", () => {
    expect(remoteAccessRow(null)).toEqual({ on: false, hint: "Checking…" });
  });

  it("is off by default, and says the phone reaches the computer only at home", () => {
    const row = remoteAccessRow({
      enabled: false,
      state: "off",
      url: null,
      awake: false,
      detail: null,
    });
    expect(row.on).toBe(false);
    expect(row.hint).toMatch(/only on the home network/);
  });

  it("is on, and works from anywhere, once the tunnel is up", () => {
    const row = remoteAccessRow({
      enabled: true,
      state: "on",
      url: "wss://quiet-river.trycloudflare.com",
      awake: true,
      detail: null,
    });
    expect(row.on).toBe(true);
    expect(row.hint).toMatch(/from anywhere/);
  });

  it("says the tunnel is starting while its address is not known yet", () => {
    const row = remoteAccessRow({
      enabled: true,
      state: "starting",
      url: null,
      awake: true,
      detail: null,
    });
    expect(row.on).toBe(true);
    expect(row.hint).toMatch(/not known yet/);
  });

  it("explains that cloudflared is missing, and adds the host's own reason", () => {
    const row = remoteAccessRow({
      enabled: true,
      state: "not_installed",
      url: null,
      awake: false,
      detail: "cloudflared was not found.",
    });
    expect(row.hint).toMatch(/Needs cloudflared/);
    expect(row.hint).toMatch(/cloudflared was not found\./);
  });

  it("never names Tailscale, which the tunnel replaces", () => {
    for (const state of ["off", "starting", "on", "restarting", "not_installed"]) {
      const row = remoteAccessRow({ enabled: true, state, url: null, awake: false, detail: null });
      expect(row.hint).not.toMatch(/Tailscale/);
    }
  });

  it("shows the VPN notice only while a VPN is the active network", () => {
    expect(vpnNotice(true)).toBe(
      "A VPN is on. Some apps stop sending notifications while one is on.",
    );
    expect(vpnNotice(false)).toBeNull();
    expect(vpnNotice(undefined)).toBeNull();
  });
});

describe("nativeVpnActive (Sprint 26, row 23)", () => {
  afterEach(() => {
    delete (globalThis as unknown as { Capacitor?: unknown }).Capacitor;
  });

  function withVpn(vpn: () => Promise<unknown>) {
    (globalThis as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: { IrisLink: { vpn } },
    };
  }

  it("reports a VPN only when the native app says the active network is one", async () => {
    withVpn(async () => ({ active: true }));
    expect(await nativeVpnActive()).toBe(true);
    withVpn(async () => ({ active: false }));
    expect(await nativeVpnActive()).toBe(false);
  });

  it("reports no VPN outside the Android app, and when the call fails", async () => {
    expect(await nativeVpnActive()).toBe(false);
    withVpn(async () => {
      throw new Error("bridge gone");
    });
    expect(await nativeVpnActive()).toBe(false);
  });
});

describe("the Settings menu: one guide block, single-line rows (Sprint 36, row 73)", () => {
  const sheetSrc = readFileSync(join(www, "settings-sheet.js"), "utf8");

  it("draws each row with a label and its value, and no hint under it", () => {
    const rowFn = sheetSrc.slice(
      sheetSrc.indexOf("const row = "),
      sheetSrc.indexOf("openSheet(", sheetSrc.indexOf("const row = ")),
    );
    expect(rowFn).not.toMatch(/hint/);
    expect(rowFn).toMatch(/class="lbl"/);
  });

  it("names every row in one guide block at the top of the menu", () => {
    const start = sheetSrc.indexOf("<h3>Settings</h3>");
    const block = sheetSrc.slice(start, start + 2200);
    expect(block).toMatch(/setGuide/);
    for (const name of [
      "Repo",
      "Legs",
      "History",
      "New chat",
      "Routing",
      "Approvals",
      "Theme",
      "Model ladder",
      "Remote access",
      "Permissions",
      "Model",
    ]) {
      expect(sheetSrc).toContain(`["${name}"`);
    }
  });

  it("keeps each guide line to one line on the screen", () => {
    const css = readFileSync(join(www, "css", "remote-a.css"), "utf8");
    expect(css).toMatch(/\.setLine \{[^}]*white-space:\s*nowrap/);
  });
});

describe("a pick keeps the Settings sheet open (Sprint 36, row 74)", () => {
  const sheetSrc = readFileSync(join(www, "settings-sheet.js"), "utf8");

  it("does not close the sheet before a settings action runs", () => {
    expect(sheetSrc).not.toMatch(/closeSheet\(\);\n\s*handlers\[t\.dataset\.act\]/);
    expect(sheetSrc).toContain("handlers[t.dataset.act]?.();");
  });

  it("re-draws the approval, send-mode and theme pickers with the new tick, instead of closing", () => {
    expect(sheetSrc).toContain("showApprovalSheet(t.dataset.level, leg, onPick);");
    expect(sheetSrc).toContain("showSendModeSheet(t.dataset.mode, onPick);");
    expect(sheetSrc).toContain("showThemeSheet(t.dataset.themePick, onPick);");
  });
});
