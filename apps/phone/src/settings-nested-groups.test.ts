// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../www/shell.js", () => ({ openSheet: vi.fn(), closeSheet: vi.fn() }));

import { openSheet } from "../www/shell.js";
import { showSettingsGroup, showSettingsSheet } from "../www/settings-sheet.js";

const noop = () => {};

/** Every Settings handler, so every row is drawn. A test removes the ones it does not want shown. */
function allOpts(): Record<string, unknown> {
  return {
    manual: true,
    modelName: "Auto",
    onLegs: noop,
    onModel: noop,
    onTheme: noop,
    themeId: "cyberpunk",
    onThemePresets: noop,
    onLadder: noop,
    onRoutingLadder: noop,
    onUsageMeters: noop,
    onBudget: noop,
    onLeaderboard: noop,
    onAutonomy: noop,
    onCloudMode: noop,
    onImport: noop,
    onPlugins: noop,
    onMcpOAuth: noop,
    onBotSecrets: noop,
    onBotMemory: noop,
    onUserProfile: noop,
    onVoices: noop,
    onTextSize: noop,
    onTasks: noop,
    onMobileShell: noop,
    onQuickCapture: noop,
    onSearch: noop,
    onGlossary: noop,
    onScheduleBuilder: noop,
    onScheduleHistory: noop,
    onScheduleCalendar: noop,
    onCommitments: noop,
    onDlqAndHeld: noop,
    onWorkflowCanvas: noop,
    onRemoteAccess: noop,
    remote: null,
    onSavedHosts: noop,
    onScanQr: noop,
    onPushAlerts: noop,
    onMeshStatus: noop,
    onWakeOnLan: noop,
    onStartWithWindows: noop,
    onConnectionDoctor: noop,
    onFirstRunDoctor: noop,
    onDeviceScopes: noop,
    onAppLock: noop,
    onPermissions: noop,
    onAuditExport: noop,
    onBackupRestore: noop,
    onOfflineCache: noop,
    onAbout: noop,
  };
}

/** The row names a menu draws, read from its data-act attributes. */
function actsOf(html: string): string[] {
  return [...html.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1]);
}

/** The HTML of the most recently opened sheet. */
function lastSheetHtml(): string {
  const calls = vi.mocked(openSheet).mock.calls;
  return String(calls[calls.length - 1][0]);
}

beforeEach(() => {
  vi.mocked(openSheet).mockClear();
  document.body.innerHTML = "";
});

describe("the top Settings menu lists six balanced groups (UX-10, max 2 levels deep)", () => {
  it("draws Routing & Models, Connections & Remote, Bots & Extensions, Notifications, Appearance, and System", () => {
    showSettingsSheet(allOpts());
    const acts = actsOf(lastSheetHtml());
    for (const top of ["models", "connect", "agents", "notifications", "look", "system"]) {
      expect(acts).toContain(top);
    }
    for (const flat of ["schedules", "tools", "protect", "diagnostics"]) {
      expect(acts).not.toContain(flat);
    }
  });
});

describe("Connections & Remote holds pairing, legs, cloud mode, and host reachability", () => {
  it("draws legs, cloudmode, remote, saved-hosts, scan-qr, mesh, wol, autostart without push-alerts", () => {
    showSettingsGroup("connect", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(
      expect.arrayContaining([
        "legs",
        "cloudmode",
        "remote",
        "saved-hosts",
        "scan-qr",
        "mesh-status",
        "wol",
        "autostart",
      ]),
    );
    expect(acts).not.toContain("push-alerts");
    expect(acts).not.toContain("conn-doctor");
  });
});

describe("Notifications & Live View renders inline switches for OD-6 channels", () => {
  it("draws all 6 notification switches and Push Alerts", () => {
    showSettingsGroup("notifications", allOpts());
    const html = lastSheetHtml();
    expect(html.match(/data-set-notify=/g)).toHaveLength(6);
    expect(actsOf(html)).toContain("push-alerts");
  });
});

describe("System & Data uses flat inline sections (Schedules, Tools, Security & Data, Diagnostics)", () => {
  it("renders schedules, tools, protect/data, and diagnostics rows in one level-2 sheet", () => {
    showSettingsGroup("system", allOpts());
    const html = lastSheetHtml();
    const acts = actsOf(html);
    for (const heading of ["Schedules", "Tools", "Security &amp; Data", "Diagnostics"]) {
      expect(html).toContain(heading);
    }
    expect(acts).toEqual(
      expect.arrayContaining([
        "schedule-builder",
        "schedule-calendar",
        "schedule-history",
        "commitments",
        "dlq-held",
        "workflow-canvas",
        "tasks",
        "mobile-shell",
        "quick-capture",
        "search",
        "glossary",
        "device-scopes",
        "app-lock",
        "perms",
        "audit-export",
        "backup-restore",
        "offline-cache",
        "conn-doctor",
        "first-run-doctor",
        "about",
      ]),
    );
  });

  it("omits empty sections cleanly", () => {
    const opts = {
      ...allOpts(),
      onScheduleBuilder: undefined,
      onScheduleCalendar: undefined,
      onScheduleHistory: undefined,
      onCommitments: undefined,
      onDlqAndHeld: undefined,
      onWorkflowCanvas: undefined,
    };
    showSettingsGroup("system", opts);
    expect(lastSheetHtml()).not.toContain(">Schedules<");
    expect(lastSheetHtml()).toContain("about");
  });
});
