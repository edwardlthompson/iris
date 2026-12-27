/** Settings sheet (gear, top right) and the send-mode sheet (message box). */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { sortAlpha } from "./list-sort.js";
import { approvalRows } from "./approval-model.js";
import { hapticKindFor, playHaptic } from "./haptics.js";
import { CLOUD_MODES, needsCloudConfirm } from "./cloud-mode-model.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Repo, History, Routing and Approvals live on the Chat tab's shortcut strip, so they are not repeated here.
 * Reload session is the reload button on the message box, Bots have their own tab, and Diff review lives on the Files tab.
 */

/**
 * Settings groups. The top menu lists them; each opens a sub menu. A sub menu lists its nested groups first, then its
 * own rows, so a long group (Tools, System) splits into a few short lists instead of one long one.
 */
const SETTINGS_GROUPS = [
  { id: "models", label: "Models", hint: "model, ladders, usage meters, budget, leaderboard" },
  { id: "agents", label: "Agents", hint: "legs, autonomy, cloud mode, plugins, MCP, bots" },
  { id: "look", label: "Look", hint: "theme, text size, read-aloud voices" },
  { id: "tools", label: "Tools", hint: "tasks, shell, capture, search, glossary, schedules" },
  { id: "system", label: "System", hint: "connect, check, protect, data, about" },
];

/** Groups nested inside a top group's sub menu. Each opens its rows the way a top group does. */
const SUB_GROUPS = [
  { id: "schedules", parent: "tools", label: "Schedules", hint: "builder, calendar, history, held runs" },
  { id: "connect", parent: "system", label: "Connect", hint: "remote access, paired PCs, push, wake" },
  { id: "check", parent: "system", label: "Check", hint: "connection and first-run diagnostics" },
  { id: "protect", parent: "system", label: "Protect", hint: "scopes, app lock, permissions, audit log" },
  { id: "data", parent: "system", label: "Data", hint: "encrypted backup and offline cache" },
];

/** The top group a Settings group sits in: itself, or its parent when it is nested. */
const topGroupOf = (id) => SUB_GROUPS.find((s) => s.id === id)?.parent || id;

/** A Settings value is a plain value or a function that reads it now, so a menu redrawn after a change shows the change. */
const now = (v) => (typeof v === "function" ? v() : v);

/**
 * Every Settings row as [name, guide line, group, shown now, act, html]. A sub menu lists the guide lines of its rows
 * above them. The flags say which rows this app can run right now.
 */
function settingsRows(opts) {
  const {
    manual = false,
    modelName = "",
    themeName = "Cyberpunk",
    onLadder,
    onRoutingLadder,
    onUsageMeters,
    usageMetersValue = "",
    onBudget,
    costsValue = "",
    onLeaderboard,
    onAutonomy,
    onCloudMode,
    cloudModeValue = "",
    onImport,
    importValue = "",
    onVoices,
    voicesValue = "",
    onTasks,
    onSearch,
    onGlossary,
    onRemoteAccess,
    remote = null,
    onPermissions,
    onAbout,
    aboutValue = "",
    onTextSize,
    onPlugins,
    onMcpOAuth,
    onBotSecrets,
    onBotMemory,
    onUserProfile,
    onScheduleBuilder,
    onScheduleHistory,
    onWorkflowCanvas,
    onMobileShell,
    onQuickCapture,
    onConnectionDoctor,
    onMeshStatus,
    onWakeOnLan,
    onSavedHosts,
    onScanQr,
    onStartWithWindows,
    onAppLock,
    onAuditExport,
    onThemePresets,
    onFirstRunDoctor,
    onDeviceScopes,
    onBackupRestore,
    onOfflineCache,
    onPushAlerts,
    onScheduleCalendar,
    onCommitments,
    onDlqAndHeld,
  } = opts || {};
  const remoteNow = now(remote);
  return [
    ["Legs", "agent sources and status", "agents", true, "legs", row("legs", "Legs")],
    ["Theme", "the colours of the app", "look", true, "theme", row("theme", "Theme", themeName)],
    ["Theme Presets", "accessibility presets & custom CSS vars", "look", Boolean(onThemePresets), "theme-presets", row("theme-presets", "Theme Presets")],
    ["Model", "the model a manual route uses", "models", Boolean(now(manual)), "model", row("model", "Model", modelName)],
    ["Model ladder", "75 models by score and cost", "models", Boolean(onLadder), "ladder", row("ladder", "Model ladder")],
    ["Routing ladder", "models by tier and task", "models", Boolean(onRoutingLadder), "routing-ladder", row("routing-ladder", "Routing ladder")],
    ["Usage meters", "live quota rings and reset windows", "models", Boolean(onUsageMeters), "usage-meters", row("usage-meters", "Usage meters", now(usageMetersValue))],
    ["Budget", "monthly cap, cloud cap, quiet hours", "models", Boolean(onBudget), "budget", row("budget", "Budget", costsValue || "Set a cap")],
    ["Leaderboard", "spend and usage by repo, chat and bot", "models", Boolean(onLeaderboard), "leaderboard", row("leaderboard", "Leaderboard")],
    ["Autonomy", "heartbeat, channels, SOUL, skills", "agents", Boolean(onAutonomy), "autonomy", row("autonomy", "Autonomy")],
    ["Cloud mode", "PC host, cloud or auto", "agents", Boolean(onCloudMode), "cloudmode", row("cloudmode", "Cloud mode", cloudModeValue)],
    ["Import", "pull CLIs, rules, MCP into Iris", "agents", Boolean(onImport), "import", row("import", "Import", importValue || "Scan this PC")],
    ["Plugins", "enable or disable Iris plugins", "agents", Boolean(onPlugins), "plugins", row("plugins", "Plugins")],
    ["MCP OAuth", "inspect lazy MCP tools & OAuth PKCE", "agents", Boolean(onMcpOAuth), "mcp-oauth", row("mcp-oauth", "MCP OAuth")],
    ["Bot Secrets", "per-bot saved credentials", "agents", Boolean(onBotSecrets), "bot-secrets", row("bot-secrets", "Bot Secrets")],
    ["Bot Memory", "inspect & edit bot memory", "agents", Boolean(onBotMemory), "bot-memory", row("bot-memory", "Bot Memory")],
    ["My Profile", "what Iris has learned about you", "agents", Boolean(onUserProfile), "user-profile", row("user-profile", "My Profile")],
    ["Voices", "local read-aloud voices", "look", Boolean(onVoices), "voices", row("voices", "Voices", voicesValue || "Device voice")],
    ["Text Size", "accessibility font scaling", "look", Boolean(onTextSize), "text-size", row("text-size", "Text Size")],
    ["Tasks", "background shell sessions", "tools", Boolean(onTasks), "tasks", row("tasks", "Tasks")],
    ["Mobile Shell", "run quick commands on host", "tools", Boolean(onMobileShell), "mobile-shell", row("mobile-shell", "Mobile Shell")],
    ["Quick Capture", "send clipboard or screenshot", "tools", Boolean(onQuickCapture), "quick-capture", row("quick-capture", "Quick Capture")],
    ["Schedule Builder", "create schedules in natural language", "schedules", Boolean(onScheduleBuilder), "schedule-builder", row("schedule-builder", "Schedule Builder")],
    ["Schedule Calendar", "next 7 days, overlaps & snooze", "schedules", Boolean(onScheduleCalendar), "schedule-calendar", row("schedule-calendar", "Schedule Calendar")],
    ["Schedule History", "past runs and their results", "schedules", Boolean(onScheduleHistory), "schedule-history", row("schedule-history", "Schedule History")],
    ["Commitments", "tracked deadlines & heartbeat nudges", "schedules", Boolean(onCommitments), "commitments", row("commitments", "Commitments")],
    ["Held & DLQ", "approve held runs & inspect failures", "schedules", Boolean(onDlqAndHeld), "dlq-held", row("dlq-held", "Held & DLQ")],
    ["Workflow Canvas", "visual automation flows", "schedules", Boolean(onWorkflowCanvas), "workflow-canvas", row("workflow-canvas", "Workflow Canvas")],
    ["Search", "find chats by title", "tools", Boolean(onSearch), "search", row("search", "Search")],
    ["Glossary", "what each slash command does", "tools", Boolean(onGlossary), "glossary", row("glossary", "Glossary")],
    ["Remote access", "reach this PC off the Wi-Fi", "connect", Boolean(onRemoteAccess), "remote", row("remote", "Remote access", remoteNow?.hint || "Checking…")],
    ["Saved Hosts", "switch between paired PCs", "connect", Boolean(onSavedHosts), "saved-hosts", row("saved-hosts", "Saved Hosts")],
    ["QR Pair", "pair via camera QR code", "connect", Boolean(onScanQr), "scan-qr", row("scan-qr", "QR Pair")],
    ["Push Alerts", "self-hosted ntfy or UnifiedPush", "connect", Boolean(onPushAlerts), "push-alerts", row("push-alerts", "Push Alerts")],
    ["Mesh Status", "inspect Tailscale mesh nodes", "connect", Boolean(onMeshStatus), "mesh-status", row("mesh-status", "Mesh Status")],
    ["Wake-on-LAN", "wake sleeping PC via magic packet", "connect", Boolean(onWakeOnLan), "wol", row("wol", "Wake-on-LAN")],
    ["Windows Autostart", "launch Iris Desktop at sign-in", "connect", Boolean(onStartWithWindows), "autostart", row("autostart", "Windows Autostart")],
    ["Connection Doctor", "diagnose host & network health", "check", Boolean(onConnectionDoctor), "conn-doctor", row("conn-doctor", "Connection Doctor")],
    ["First-Run Doctor", "probe runtimes, CLIs & local models", "check", Boolean(onFirstRunDoctor), "first-run-doctor", row("first-run-doctor", "First-Run Doctor")],
    ["Device Scopes", "viewer, approver, executor, admin", "protect", Boolean(onDeviceScopes), "device-scopes", row("device-scopes", "Device Scopes")],
    ["App Lock", "PIN lock & FLAG_SECURE screenshots", "protect", Boolean(onAppLock), "app-lock", row("app-lock", "App Lock")],
    ["Permissions", "notifications and background", "protect", Boolean(onPermissions), "perms", row("perms", "Permissions")],
    ["Audit Log", "download CSV audit trail", "protect", Boolean(onAuditExport), "audit-export", row("audit-export", "Audit Log")],
    ["Backup & Restore", "encrypted archive of ~/.iris", "data", Boolean(onBackupRestore), "backup-restore", row("backup-restore", "Backup & Restore")],
    ["Offline Cache", "read-only threads cached offline", "data", Boolean(onOfflineCache), "offline-cache", row("offline-cache", "Offline Cache")],
    ["About", "version, changelog, updates, donate", "system", Boolean(onAbout), "about", row("about", "About", aboutValue)],
  ];
}

/** What each Settings row does. A group's key opens its sub menu. */
function settingsHandlers(opts) {
  const o = opts || {};
  const { onGlossary, onAbout } = o;
  const handlers = {
    legs: o.onLegs,
    model: o.onModel,
    theme: () => showThemeSheet(now(o.themeId), o.onTheme),
    ladder: o.onLadder,
    "routing-ladder": o.onRoutingLadder,
    "usage-meters": o.onUsageMeters,
    budget: o.onBudget,
    leaderboard: o.onLeaderboard,
    autonomy: o.onAutonomy,
    tasks: o.onTasks,
    search: o.onSearch,
    voices: o.onVoices,
    import: o.onImport,
    glossary: () => onGlossary?.(),
    perms: o.onPermissions,
    // The row turns remote access on when it is off, and off when it is on.
    remote: () => o.onRemoteAccess?.(now(o.remote)?.on !== true),
    about: onAbout,
    "test-confetti": o.onCelebrateTest,
    cloudmode: o.onCloudMode,
    plugins: o.onPlugins,
    "mcp-oauth": o.onMcpOAuth,
    "bot-secrets": o.onBotSecrets,
    "bot-memory": o.onBotMemory,
    "user-profile": o.onUserProfile,
    "text-size": o.onTextSize,
    "mobile-shell": o.onMobileShell,
    "quick-capture": o.onQuickCapture,
    "schedule-builder": o.onScheduleBuilder,
    "schedule-history": o.onScheduleHistory,
    "workflow-canvas": o.onWorkflowCanvas,
    "saved-hosts": o.onSavedHosts,
    "scan-qr": o.onScanQr,
    "conn-doctor": o.onConnectionDoctor,
    "mesh-status": o.onMeshStatus,
    wol: o.onWakeOnLan,
    "app-lock": o.onAppLock,
    autostart: o.onStartWithWindows,
    "audit-export": o.onAuditExport,
    "theme-presets": o.onThemePresets,
    "first-run-doctor": o.onFirstRunDoctor,
    "device-scopes": o.onDeviceScopes,
    "backup-restore": o.onBackupRestore,
    "offline-cache": o.onOfflineCache,
    "push-alerts": o.onPushAlerts,
    "schedule-calendar": o.onScheduleCalendar,
    commitments: o.onCommitments,
    "dlq-held": o.onDlqAndHeld,
  };
  for (const g of SETTINGS_GROUPS) handlers[g.id] = () => showSettingsGroup(g.id, opts);
  for (const s of SUB_GROUPS) handlers[s.id] = () => showSettingsGroup(s.id, opts);
  return handlers;
}

/** Routes taps on the open Settings menu or sub menu. The sheet stays open: the person backs out with Back or Esc (row 74). */
function bindSettingsTaps(opts) {
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-act],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    const handlers = settingsHandlers(opts);
    handlers[t.dataset.act]?.();
  };
}

/** One Settings row: its label, and its value when there is one. */
const row = (act, label, value = "") => {
  const text = now(value);
  return `<button type="button" class="opt setRow" data-act="${act}"><span class="lbl">${esc(label)}</span>${text ? `<span class="val">${esc(text)}</span>` : ""}</button>`;
};

/** The top Settings menu: one row for each group that has something to show, with a guide line for each. */
export function showSettingsSheet(opts) {
  const vpnNote = opts?.vpnNote || null;
  const groups = SETTINGS_GROUPS.filter((g) => settingsRows(opts).some(([, , group, on]) => topGroupOf(group) === g.id && on));
  // The release celebration test sits on this top menu, not inside a group, so it is one tap away.
  const confetti = opts?.onCelebrateTest
    ? {
        guide: '<div class="setLine"><b>Test release confetti</b> plays the release celebration now</div>',
        row: row("test-confetti", "Test release confetti"),
      }
    : { guide: "", row: "" };
  openSheet(
    `<h3>Settings</h3>` +
      (vpnNote ? `<p class="hint">${esc(vpnNote)}</p>` : "") +
      `<div class="setGuide">${groups.map((g) => `<div class="setLine"><b>${esc(g.label)}</b> ${esc(g.hint)}</div>`).join("")}${confetti.guide}</div>` +
      groups.map((g) => row(g.id, g.label)).join("") +
      confetti.row +
      closeButtonHtml(),
    { key: "settings", redraw: () => showSettingsSheet(opts) },
  );
  bindSettingsTaps(opts);
}

/** One group as a sub menu: a guide line for each row it shows, then the rows. Back returns to the top menu. */
export function showSettingsGroup(groupId, opts) {
  const group = SETTINGS_GROUPS.find((g) => g.id === groupId) || SUB_GROUPS.find((s) => s.id === groupId);
  if (!group) return;
  const shown = settingsRows(opts).filter(([, , , on]) => on);
  // A nested group is offered only when it holds at least one row this app can run.
  const nested = SUB_GROUPS.filter((s) => s.parent === groupId && shown.some(([, , g]) => g === s.id));
  const rows = shown.filter(([, , g]) => g === groupId);
  const guide =
    nested.map((s) => `<div class="setLine"><b>${esc(s.label)}</b> ${esc(s.hint)}</div>`).join("") +
    rows.map(([name, what]) => `<div class="setLine"><b>${esc(name)}</b> ${esc(what)}</div>`).join("");
  openSheet(
    `<h3>${esc(group.label)}</h3><div class="setGuide">${guide}</div>` +
      nested.map((s) => row(s.id, s.label)).join("") +
      rows.map(([, , , , , html]) => html).join("") +
      closeButtonHtml(),
    { key: `settings-${groupId}`, redraw: () => showSettingsGroup(groupId, opts) },
  );
  bindSettingsTaps(opts);
}

/** The approval ladder for the chosen leg. Each rung shows what that leg cannot ask about. */
export function showApprovalSheet(current, leg, onPick) {
  // Each row stacks its name above its text, so a long hint never squeezes the name into a narrow column.
  const stacked = 'style="flex-direction:column;align-items:stretch;text-align:left"';
  const cliLeg = ["cursor", "antigravity", "grok"].includes(leg);
  const note = cliLeg
    ? ""
    : '<p class="hint">Claude Code always runs without phone approvals. These rungs set the Cursor, Antigravity and Grok Build legs.</p>';
  const rows = approvalRows(current, leg)
    .map(
      (r) =>
        `<button type="button" class="opt${r.on ? " on" : ""}" data-level="${r.level}" ${stacked}><span class="lbl" style="flex:none">${esc(r.label)}${r.on ? " ✓" : ""}</span><span class="hint" style="display:block;margin-top:4px">${esc(r.hint)}</span>${r.limit ? `<span class="hint" style="display:block;margin-top:4px">${esc(r.limit)}</span>` : ""}</button>`,
    )
    .join("");
  openSheet(`<h3>Approvals</h3>${note}${rows}${closeButtonHtml()}`, {
    key: "approvals",
    redraw: () => showApprovalSheet(current, leg, onPick),
  });
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-level],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    void playHaptic(hapticKindFor("select"));
    onPick?.(t.dataset.level);
    showApprovalSheet(t.dataset.level, leg, onPick);
  };
}

export const SEND_MODES = {
  queue: { label: "Queue", hint: "Wait for the agent to finish, then send this next." },
  steer: { label: "Steer", hint: "Send now, into the run that is already going." },
};

/** Two choices for what Send does while an agent is still working. */
export function showSendModeSheet(current, onPick) {
  const rows = Object.entries(SEND_MODES)
    .map(
      ([id, m]) =>
        `<button type="button" class="opt${id === current ? " on" : ""}" data-mode="${id}"><span class="lbl">${esc(m.label)}${id === current ? " ✓" : ""}</span><span class="hint">${esc(m.hint)}</span></button>`,
    )
    .join("");
  openSheet(`<h3>While the agent is running</h3>${rows}${closeButtonHtml()}`, {
    key: "send-mode",
    redraw: () => showSendModeSheet(current, onPick),
  });
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-mode],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    void playHaptic(hapticKindFor("select"));
    onPick?.(t.dataset.mode);
    showSendModeSheet(t.dataset.mode, onPick);
  };
}

/** Theme picker. Cyberpunk is the default; Professional is the plain dark look for work. */
export const THEMES = {
  cyberpunk: { label: "Cyberpunk", hint: "Neon blue and purple, yellow accents, monospace everywhere." },
  hacker: { label: "Hacker", hint: "Green on black, the live-feed terminal look." },
  "high-contrast": {
    label: "High Contrast (B&W)",
    hint: "Pure black & white, crisp borders, and high-legibility font for accessibility.",
  },
  professional: { label: "Professional", hint: "Plain dark, the VS Code palette, no glow." },
};

export function showThemeSheet(current, onPick) {
  const rows = sortAlpha(Object.entries(THEMES), ([, t]) => t.label)
    .map(
      ([id, t]) =>
        `<button type="button" class="opt${id === current ? " on" : ""}" data-theme-pick="${id}"><span class="lbl">${esc(t.label)}${id === current ? " ✓" : ""}</span><span class="hint">${esc(t.hint)}</span></button>`,
    )
    .join("");
  openSheet(`<h3>Theme</h3>${rows}${closeButtonHtml()}`, {
    key: "theme",
    redraw: () => showThemeSheet(current, onPick),
  });
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-theme-pick],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    void playHaptic(hapticKindFor("select"));
    onPick?.(t.dataset.themePick);
    showThemeSheet(t.dataset.themePick, onPick);
  };
}

/**
 * Cloud mode picker. Entering Cloud or Auto from Local asks first, because those modes spend cloud provider tokens.
 * `onPick(mode)` runs only once the mode is confirmed (or needs no confirmation).
 */
export function showCloudModeSheet(current, onPick, confirmEveryTime = false, syncOpts = null) {
  const rows = CLOUD_MODES.map(
    (m) =>
      `<button type="button" class="opt${m.id === current ? " on" : ""}" data-mode="${m.id}" style="flex-direction:column;align-items:stretch;text-align:left"><span class="lbl" style="flex:none">${esc(m.label)}${m.id === current ? " ✓" : ""}</span><span class="hint" style="display:block;margin-top:4px">${esc(m.hint)}</span></button>`,
  ).join("");
  const vaultLabel =
    syncOpts?.backedBy === "android-keystore"
      ? "Android Keystore (hardware encrypted)"
      : "browser storage (PC/web fallback)";
  const syncRow = syncOpts
    ? `<button type="button" class="opt${syncOpts.enabled ? " on" : ""}" data-sync-keys="1" style="margin-top:8px;flex-direction:column;align-items:stretch;text-align:left"><span class="lbl" style="flex:none">Mirror cloud keys to this device (${syncOpts.enabled ? "On ✓" : "Off"})</span><span class="hint" style="display:block;margin-top:4px">${esc(vaultLabel)} · ${syncOpts.keyCount || 0} synced. Wiped only on Disconnect/Unpair.</span></button>${syncOpts.onClearKeys ? `<button type="button" class="opt" data-clear-keys="1" style="margin-top:4px">Clear synced keys from this device</button>` : ""}${syncOpts.onOpenPlugins ? `<button type="button" class="opt" data-cloud-plugins="1" style="margin-top:4px">Cloud agent plugins (Copilot, Codex, Devin, Jules, OpenHands)</button>` : ""}`
    : "";
  openSheet(`<h3>Cloud mode</h3><p class="hint">Where coding and chat work runs. Local never uses cloud agents or cloud APIs.</p>${rows}${syncRow}${closeButtonHtml()}`, {
    key: "cloudmode",
    redraw: () => showCloudModeSheet(current, onPick, confirmEveryTime, syncOpts),
  });
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-mode],[data-confirm],[data-close],[data-sync-keys],[data-clear-keys],[data-cloud-plugins]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.hasAttribute("data-cloud-plugins") && syncOpts?.onOpenPlugins) {
      return syncOpts.onOpenPlugins();
    }
    if (t.hasAttribute("data-clear-keys") && syncOpts?.onClearKeys) {
      void Promise.resolve(syncOpts.onClearKeys()).then((nextSync) =>
        showCloudModeSheet(current, onPick, confirmEveryTime, { ...syncOpts, ...(nextSync || {}) }),
      );
      return;
    }
    if (t.hasAttribute("data-sync-keys") && syncOpts?.onToggle) {
      const nextSync = syncOpts.onToggle();
      return showCloudModeSheet(current, onPick, confirmEveryTime, { ...syncOpts, ...nextSync });
    }
    if (t.dataset.confirm === "no") return showCloudModeSheet(current, onPick, confirmEveryTime, syncOpts);
    if (t.dataset.confirm === "yes") {
      onPick?.(t.dataset.target);
      return showCloudModeSheet(t.dataset.target, onPick, confirmEveryTime, syncOpts);
    }
    const next = t.dataset.mode;
    if (needsCloudConfirm(current, next, confirmEveryTime)) {
      openSheet(
        `<h3>Turn on ${esc(CLOUD_MODES.find((m) => m.id === next).label)} mode?</h3><p class="hint">Cloud and Auto spend your cloud provider tokens. Each turn bills your cloud accounts, not the PC host.</p><button type="button" class="opt on" data-confirm="yes" data-target="${next}">Turn on</button><button type="button" class="opt" data-confirm="no">Keep ${esc(CLOUD_MODES.find((m) => m.id === current).label)}</button>`,
        { key: "cloudmode-confirm", redraw: () => showCloudModeSheet(current, onPick, confirmEveryTime, syncOpts) },
      );
      return;
    }
    void playHaptic(hapticKindFor("select"));
    onPick?.(next);
    showCloudModeSheet(next, onPick, confirmEveryTime, syncOpts);
  };
}
