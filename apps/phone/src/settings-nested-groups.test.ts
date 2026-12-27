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

describe("the top Settings menu lists the five groups and no nested group", () => {
  it("draws Models, Agents, Look, Tools and System, each once", () => {
    showSettingsSheet(allOpts());
    const acts = actsOf(lastSheetHtml());
    for (const top of ["models", "agents", "look", "tools", "system"]) expect(acts).toContain(top);
    for (const nested of ["schedules", "connect", "check", "protect", "data"])
      expect(acts).not.toContain(nested);
  });
});

describe("Tools keeps the everyday tools and nests the schedule rows in Schedules", () => {
  it("draws Tasks, Mobile Shell, Quick Capture, Search, Glossary and a Schedules entry", () => {
    showSettingsGroup("tools", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(
      expect.arrayContaining([
        "tasks",
        "mobile-shell",
        "quick-capture",
        "search",
        "glossary",
        "schedules",
      ]),
    );
    for (const moved of [
      "schedule-builder",
      "schedule-calendar",
      "schedule-history",
      "commitments",
      "dlq-held",
      "workflow-canvas",
    ]) {
      expect(acts).not.toContain(moved);
    }
  });

  it("Schedules draws the six schedule rows, and nothing from Tools", () => {
    showSettingsGroup("schedules", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(
      expect.arrayContaining([
        "schedule-builder",
        "schedule-calendar",
        "schedule-history",
        "commitments",
        "dlq-held",
        "workflow-canvas",
      ]),
    );
    expect(acts).not.toContain("tasks");
    expect(acts).not.toContain("search");
  });

  it("the schedule guide lines say what each row shows, and History no longer repeats Calendar", () => {
    showSettingsGroup("schedules", allOpts());
    const html = lastSheetHtml();
    expect(html).toContain("<b>Schedule History</b> past runs and their results");
    expect(html).toContain("<b>Schedule Calendar</b> next 7 days, overlaps &amp; snooze");
  });
});

describe("System keeps four nested groups and About", () => {
  it("System draws Connect, Check, Protect, Data and About, and none of their rows", () => {
    showSettingsGroup("system", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(expect.arrayContaining(["connect", "check", "protect", "data", "about"]));
    for (const row of [
      "remote",
      "push-alerts",
      "conn-doctor",
      "device-scopes",
      "backup-restore",
      "perms",
    ]) {
      expect(acts).not.toContain(row);
    }
  });

  it("Connect draws remote access, paired PCs, push, mesh, wake and autostart", () => {
    showSettingsGroup("connect", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(
      expect.arrayContaining([
        "remote",
        "saved-hosts",
        "scan-qr",
        "push-alerts",
        "mesh-status",
        "wol",
        "autostart",
      ]),
    );
    expect(acts).not.toContain("conn-doctor");
    expect(acts).not.toContain("perms");
  });

  it("Check draws the two doctors", () => {
    showSettingsGroup("check", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(expect.arrayContaining(["conn-doctor", "first-run-doctor"]));
    expect(acts).not.toContain("remote");
  });

  it("Protect draws device scopes, app lock, permissions and the audit log", () => {
    showSettingsGroup("protect", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(
      expect.arrayContaining(["device-scopes", "app-lock", "perms", "audit-export"]),
    );
    expect(acts).not.toContain("backup-restore");
  });

  it("Data draws backup and restore, and offline cache", () => {
    showSettingsGroup("data", allOpts());
    const acts = actsOf(lastSheetHtml());
    expect(acts).toEqual(expect.arrayContaining(["backup-restore", "offline-cache"]));
    expect(acts).not.toContain("device-scopes");
  });

  it("a nested group with nothing shown is not offered in its parent", () => {
    const opts = {
      ...allOpts(),
      onSavedHosts: undefined,
      onScanQr: undefined,
      onRemoteAccess: undefined,
    };
    for (const k of [
      "onConnectionDoctor",
      "onFirstRunDoctor",
      "onDeviceScopes",
      "onAppLock",
      "onPermissions",
      "onAuditExport",
      "onBackupRestore",
      "onOfflineCache",
      "onPushAlerts",
      "onMeshStatus",
      "onWakeOnLan",
      "onStartWithWindows",
    ]) {
      (opts as Record<string, unknown>)[k] = undefined;
    }
    showSettingsGroup("system", opts);
    const acts = actsOf(lastSheetHtml());
    expect(acts).not.toContain("connect");
    expect(acts).not.toContain("check");
    expect(acts).toContain("about");
  });
});
