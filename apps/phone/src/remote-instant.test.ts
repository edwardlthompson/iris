import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { REMOTE_REPLY_MS, remoteAccessRow, remoteRowFor } from "../www/onboarding-state.js";
import { createSheetLevels } from "../www/sheet-levels.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const off = { enabled: false, state: "off", url: null, awake: false, detail: null };
const on = { enabled: true, state: "on", url: "wss://example.invalid", awake: true, detail: null };

describe("the Remote access row moves at once, before the host answers", () => {
  it("with no change pending, it shows what the host last said", () => {
    expect(remoteRowFor(off, null, null)).toEqual(remoteAccessRow(off));
  });

  it("a tap to turn it on shows Turning on at once", () => {
    expect(remoteRowFor(off, { enabled: true }, null)).toEqual({ on: true, hint: "Turning on…" });
  });

  it("a tap to turn it off shows Turning off at once", () => {
    expect(remoteRowFor(on, { enabled: false }, null)).toEqual({ on: false, hint: "Turning off…" });
  });

  it("a notice replaces the hint and keeps the host's state", () => {
    expect(remoteRowFor(off, null, "Not connected to the computer yet.")).toEqual({
      on: false,
      hint: "Not connected to the computer yet.",
    });
  });

  it("a change still pending wins over an old notice", () => {
    expect(remoteRowFor(off, { enabled: true }, "old notice")).toEqual({
      on: true,
      hint: "Turning on…",
    });
  });

  it("the reply timeout is a few seconds, not instant and not minutes", () => {
    expect(REMOTE_REPLY_MS).toBeGreaterThanOrEqual(5000);
    expect(REMOTE_REPLY_MS).toBeLessThanOrEqual(15000);
  });
});

describe("the Remote access tap is wired to redraw the menu at once", () => {
  const boot = readFileSync(join(www, "boot.js"), "utf8");
  const shell = readFileSync(join(www, "shell.js"), "utf8");

  it("the row reads the pending change, and the menu is drawn again when it changes", () => {
    expect(boot).toMatch(
      /remote: \(\) => remoteRowFor\(remoteStatus, remotePending, remoteNotice\)/,
    );
    expect(boot).toMatch(/redrawMenu\("settings-system"\)/);
  });

  it("the tap marks the change pending before it sends, and arms the reply timeout", () => {
    const tap = boot.slice(
      boot.indexOf("onRemoteAccess: (enabled) =>"),
      boot.indexOf("vpnNote: vpnNotice"),
    );
    const pending = tap.indexOf("remotePending = { enabled }");
    const send = tap.indexOf('ws.send(JSON.stringify({ type: "remote_access", enabled }))');
    expect(pending).toBeGreaterThan(-1);
    expect(pending).toBeLessThan(send);
    expect(tap).toMatch(/setTimeout\(/);
    expect(tap).toMatch(/REMOTE_REPLY_MS/);
  });

  it("the host's answer settles the row, and a host without remote access says so", () => {
    expect(boot).toMatch(/function settleRemoteRow\(\) \{/);
    expect(boot).toMatch(/settleRemoteRow\(\);/);
    expect(boot).toMatch(/msg\.reason === "remote_access_unavailable"/);
  });

  it("shell.js can draw the open menu again by its key", () => {
    expect(shell).toMatch(/export function redrawMenu\(key\)/);
  });
});

describe("sheet levels can say which menu is on screen", () => {
  it("current() names the level on screen, and null when no sheet is open", () => {
    const levels = createSheetLevels();
    expect(levels.current()).toBeNull();
    levels.show({ key: "settings-system", redraw: () => {} }, { snapshot: () => ({}) });
    expect(levels.current()).toMatchObject({ key: "settings-system" });
  });
});
