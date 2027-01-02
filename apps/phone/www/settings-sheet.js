/** Settings sheet (gear, top right) and the send-mode sheet (message box). */
import { closeSheet, openSheet } from "./shell.js";
import { sortAlpha } from "./list-sort.js";
import { approvalRows } from "./approval-model.js";
import { hapticKindFor, playHaptic } from "./haptics.js";
import { CLOUD_MODES, needsCloudConfirm } from "./cloud-mode-model.js";
import { menuRowHtml, sheetHeadHtml, switchRowHtml } from "./ui-primitives.js";
import { NOTIFY_CHANNELS } from "./live-filter.js";
import { getNotifyChannels, setNotifyChannel } from "./live-edit-ui.js";

/** Leading emoji icons for every level-2 Settings row (keeps row(act, label, value) signature unchanged). */
const ROW_ICONS = {
  legs: "🔌",
  theme: "🎨",
  "theme-presets": "✨",
  model: "🧠",
  ladder: "🪜",
  "routing-ladder": "🔀",
  "usage-meters": "📊",
  budget: "💸",
  leaderboard: "🏆",
  autonomy: "🧭",
  cloudmode: "☁️",
  "mesh-status": "🕸️",
  wol: "🌅",
  autostart: "🚀",
  "stt-settings": "🎙️",
  import: "📥",
  plugins: "🧩",
  "mcp-oauth": "🔑",
  "bot-secrets": "🔐",
  "bot-memory": "🧠",
  "user-profile": "👤",
  voices: "🔊",
  "text-size": "🔤",
  tasks: "⚙️",
  "mobile-shell": "🖥️",
  "quick-capture": "📸",
  "schedule-builder": "⏰",
  "schedule-calendar": "📅",
  "schedule-history": "🕘",
  commitments: "📌",
  "dlq-held": "🚧",
  "workflow-canvas": "🗺️",
  search: "🔍",
  glossary: "📖",
  remote: "🌐",
  "saved-hosts": "💻",
  "scan-qr": "📷",
  "push-alerts": "📲",
  "conn-doctor": "🩺",
  "first-run-doctor": "🔬",
  "test-confetti": "🎉",
  "device-scopes": "🪪",
  "app-lock": "🔒",
  perms: "🛡️",
  "audit-export": "📜",
  "backup-restore": "💾",
  "offline-cache": "📦",
  about: "ℹ️",
};

const APPROVAL_ICONS = { ask: "🙋", auto: "⚡", plan: "📝", turbo: "🚀", full: "🔥" };
const SEND_MODE_ICONS = { queue: "⏳", steer: "🧭" };
const THEME_ICONS = { cyberpunk: "🌆", hacker: "🟢", "high-contrast": "⬛", professional: "💼" };
const CLOUD_MODE_ICONS = { local: "🏠", auto: "⚖️", cloud: "☁️" };

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Six balanced top groups (max 2 levels deep; UX-10).
 * Repo, History, Routing, and Approvals live on the Code tab bar to avoid duplication.
 */
const SETTINGS_GROUPS = [
  { id: "models", icon: "⚡", label: "Routing & Models", hint: "Model, ladders, budget, meters" },
  { id: "connect", icon: "🔗", label: "Connections & Remote", hint: "Cloud mode, legs, pairing, hosts" },
  { id: "agents", icon: "🤖", label: "Bots & Extensions", hint: "Autonomy, plugins, MCP, memory" },
  { id: "notifications", icon: "🔔", label: "Notifications & Live View", hint: "Channels, alerts, quiet hours" },
  { id: "look", icon: "🎨", label: "Appearance & Audio", hint: "Theme, text size, voices, STT" },
  { id: "system", icon: "🛠️", label: "System & Data", hint: "Schedules, tools, security, diagnostics" },
];

/** Section labels shown inside level-2 groups (flat — zero extra drill-down level). */
const SUB_SECTIONS = {
  schedules: "Schedules",
  tools: "Tools",
  protect: "Security & Data",
  diagnostics: "Diagnostics",
};

const GROUP_OF_SUB = {
  schedules: "system",
  tools: "system",
  protect: "system",
  data: "system",
  check: "system",
  diagnostics: "system",
};

const topGroupOf = (id) => GROUP_OF_SUB[id] || id;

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
    onDevices,
    onBackupRestore,
    onOfflineCache,
    onPushAlerts,
    onScheduleCalendar,
    onCommitments,
    onDlqAndHeld,
  } = opts || {};
  const remoteNow = now(remote);
  return [
    ["Legs", "agent sources and status", "connect", true, "legs", row("legs", "Legs")],
    ["Theme", "the colours of the app", "look", true, "theme", row("theme", "Theme", themeName)],
    ["Theme Presets", "accessibility presets & custom CSS vars", "look", Boolean(onThemePresets), "theme-presets", row("theme-presets", "Theme Presets")],
    ["Model", "the model a manual route uses", "models", Boolean(now(manual)), "model", row("model", "Model", modelName)],
    ["Model ladder", "75 models by score and cost", "models", Boolean(onLadder), "ladder", row("ladder", "Model ladder")],
    ["Routing ladder", "models by tier and task", "models", Boolean(onRoutingLadder), "routing-ladder", row("routing-ladder", "Routing ladder")],
    ["Usage meters", "live quota rings and reset windows", "models", Boolean(onUsageMeters), "usage-meters", row("usage-meters", "Usage meters", now(usageMetersValue))],
    ["Budget", "monthly cap, cloud cap, quiet hours", "models", Boolean(onBudget), "budget", row("budget", "Budget", costsValue || "Set a cap")],
    ["Leaderboard", "spend and usage by repo, chat and bot", "models", Boolean(onLeaderboard), "leaderboard", row("leaderboard", "Leaderboard")],
    ["Autonomy", "heartbeat, channels, SOUL, skills", "agents", Boolean(onAutonomy), "autonomy", row("autonomy", "Autonomy")],
    ["Cloud mode", "PC host, cloud or auto", "connect", Boolean(onCloudMode), "cloudmode", row("cloudmode", "Cloud mode", cloudModeValue)],
    ["Mesh Status", "inspect Tailscale mesh nodes", "connect", Boolean(onMeshStatus), "mesh-status", row("mesh-status", "Mesh Status")],
    ["Wake-on-LAN", "wake sleeping PC via magic packet", "connect", Boolean(onWakeOnLan), "wol", row("wol", "Wake-on-LAN")],
    ["Windows Autostart", "launch Iris Desktop at sign-in", "connect", Boolean(onStartWithWindows), "autostart", row("autostart", "Windows Autostart")],
    ["STT Engine", "streaming dictation & cleanup", "look", Boolean(opts?.onSttSettings), "stt-settings", row("stt-settings", "Dictation & STT", now(opts?.sttValue) || "Auto")],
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
    ["Push Alerts", "self-hosted ntfy or UnifiedPush", "notifications", Boolean(onPushAlerts), "push-alerts", row("push-alerts", "Push Alerts")],
    ["Connection Doctor", "diagnose host & network health", "diagnostics", Boolean(onConnectionDoctor), "conn-doctor", row("conn-doctor", "Connection Doctor")],
    ["First-Run Doctor", "probe runtimes, CLIs & local models", "diagnostics", Boolean(onFirstRunDoctor), "first-run-doctor", row("first-run-doctor", "First-Run Doctor")],
    ["Test release confetti", "play release celebration now", "diagnostics", Boolean(opts?.onCelebrateTest), "test-confetti", row("test-confetti", "Test release confetti")],
    ["Device Scopes", "viewer, approver, executor, admin", "protect", Boolean(onDeviceScopes), "device-scopes", row("device-scopes", "Device Scopes")],
    ["Devices & Access", "QR invites, roles, disconnect & remove", "protect", Boolean(onDevices), "devices", row("devices", "Devices & Access")],
    ["App Lock", "PIN lock & FLAG_SECURE screenshots", "protect", Boolean(onAppLock), "app-lock", row("app-lock", "App Lock")],
    ["Permissions", "notifications and background", "protect", Boolean(onPermissions), "perms", row("perms", "Permissions")],
    ["Audit Log", "download CSV audit trail", "protect", Boolean(onAuditExport), "audit-export", row("audit-export", "Audit Log")],
    ["Backup & Restore", "encrypted archive of ~/.iris", "protect", Boolean(onBackupRestore), "backup-restore", row("backup-restore", "Backup & Restore")],
    ["Offline Cache", "read-only threads cached offline", "protect", Boolean(onOfflineCache), "offline-cache", row("offline-cache", "Offline Cache")],
    ["About", "version, changelog, updates, donate", "diagnostics", Boolean(onAbout), "about", row("about", "About", aboutValue)],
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
    devices: o.onDevices,
    "backup-restore": o.onBackupRestore,
    "offline-cache": o.onOfflineCache,
    "push-alerts": o.onPushAlerts,
    "schedule-calendar": o.onScheduleCalendar,
    commitments: o.onCommitments,
    "dlq-held": o.onDlqAndHeld,
    "stt-settings": o.onSttSettings,
  };
  for (const g of SETTINGS_GROUPS) handlers[g.id] = () => showSettingsGroup(g.id, opts);
  return handlers;
}

/** Routes taps on the open Settings menu or sub menu. */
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
  sheet.onchange = (ev) => {
    const t = ev.target;
    if (t?.matches?.("[data-set-notify]")) {
      const key = t.getAttribute("data-set-notify");
      if (key) setNotifyChannel(key, Boolean(t.checked));
    }
  };
}

const row = (act, label, value = "") =>
  menuRowHtml({ icon: ROW_ICONS[act] || "•", act, label, value: now(value), chevron: true });

/** Top Settings menu: 6 balanced groups with icons, hints, and chevrons (no dead .setGuide wall). */
export function showSettingsSheet(opts) {
  const vpnNote = opts?.vpnNote || null;
  const groups = SETTINGS_GROUPS.filter(
    (g) => g.id === "notifications" || settingsRows(opts).some(([, , group, on]) => topGroupOf(group) === g.id && on),
  );
  openSheet(
    sheetHeadHtml({ title: "Settings" }) +
      (vpnNote ? `<p class="hint">${esc(vpnNote)}</p>` : "") +
      groups
        .map((g) => menuRowHtml({ icon: g.icon, label: g.label, hint: g.hint, act: g.id, chevron: true }))
        .join(""),
    { key: "settings", redraw: () => showSettingsSheet(opts) },
  );
  bindSettingsTaps(opts);
}

/** Level-2 group sheet with clean inline section headers (never drills 4 levels deep). */
export function showSettingsGroup(groupId, opts) {
  const group = SETTINGS_GROUPS.find((g) => g.id === groupId);
  if (!group) return;
  const shown = settingsRows(opts).filter(([, , g, on]) => on && topGroupOf(g) === groupId);
  let body = "";
  if (groupId === "notifications") {
    const ch = getNotifyChannels();
    body +=
      `<div class="uxGroupHead">Notification channels</div>` +
      NOTIFY_CHANNELS.map((c) =>
        switchRowHtml({
          label: c.label,
          checked: Boolean(ch[c.key]),
          dataAttr: `data-set-notify="${esc(c.key)}"`,
        }),
      ).join("") +
      `<div class="uxGroupHead">Delivery</div>`;
  }
  const direct = shown.filter(([, , g]) => g === groupId);
  body += direct.map(([, , , , , html]) => html).join("");
  if (groupId === "system") {
    for (const [subKey, heading] of Object.entries(SUB_SECTIONS)) {
      const items = shown.filter(([, , g]) => g === subKey);
      if (!items.length) continue;
      body += `<div class="uxGroupHead">${esc(heading)}</div>` + items.map(([, , , , , html]) => html).join("");
    }
  }
  openSheet(
    sheetHeadHtml({ title: group.label, back: true, subtitle: group.hint }) + body,
    { key: `settings-${groupId}`, redraw: () => showSettingsGroup(groupId, opts) },
  );
  bindSettingsTaps(opts);
}

/** The approval ladder for the chosen leg. Each rung shows what that leg cannot ask about. */
export function showApprovalSheet(current, leg, onPick) {
  const cliLeg = ["cursor", "antigravity", "grok"].includes(leg);
  const note = cliLeg
    ? ""
    : '<p class="hint">Claude Code always runs without phone approvals. These rungs set the Cursor, Antigravity and Grok Build legs.</p>';
  const rows = approvalRows(current, leg)
    .map((r) =>
      menuRowHtml({
        icon: APPROVAL_ICONS[r.level] || "🛡️",
        label: r.label,
        hint: [r.hint, r.limit].filter(Boolean).join(" · "),
        value: r.on ? "✓" : "",
        className: r.on ? "on" : "",
        attrs: `data-level="${esc(r.level)}"`,
      }),
    )
    .join("");
  openSheet(sheetHeadHtml({ title: "Approvals", back: true, subtitle: "When tools ask for permission" }) + note + rows, {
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
    .map(([id, m]) =>
      menuRowHtml({
        icon: SEND_MODE_ICONS[id] || "➡️",
        label: m.label,
        hint: m.hint,
        value: id === current ? "✓" : "",
        className: id === current ? "on" : "",
        attrs: `data-mode="${esc(id)}"`,
      }),
    )
    .join("");
  openSheet(sheetHeadHtml({ title: "While running", back: true, subtitle: "What Send does mid-turn" }) + rows, {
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
    .map(([id, t]) =>
      menuRowHtml({
        icon: THEME_ICONS[id] || "🎨",
        label: t.label,
        hint: t.hint,
        value: id === current ? "✓" : "",
        className: id === current ? "on" : "",
        attrs: `data-theme-pick="${esc(id)}"`,
      }),
    )
    .join("");
  openSheet(sheetHeadHtml({ title: "Theme", back: true, subtitle: "Colours and contrast" }) + rows, {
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
  const rows = CLOUD_MODES.map((m) =>
    menuRowHtml({
      icon: CLOUD_MODE_ICONS[m.id] || "☁️",
      label: m.label,
      hint: m.hint,
      value: m.id === current ? "✓" : "",
      className: m.id === current ? "on" : "",
      attrs: `data-mode="${esc(m.id)}"`,
    }),
  ).join("");
  const vaultLabel =
    syncOpts?.backedBy === "android-keystore"
      ? "Android Keystore (hardware encrypted)"
      : "browser storage (PC/web fallback)";
  const syncRow = syncOpts
    ? `<div class="uxGroupHead">Synced credentials</div>` +
      menuRowHtml({
        icon: "🔐",
        label: "Mirror cloud keys to this device",
        hint: `${vaultLabel} · ${syncOpts.keyCount || 0} synced. Wiped only on Disconnect.`,
        value: syncOpts.enabled ? "On ✓" : "Off",
        className: syncOpts.enabled ? "on" : "",
        attrs: 'data-sync-keys="1"',
      }) +
      (syncOpts.onClearKeys
        ? menuRowHtml({ icon: "🧹", label: "Clear synced keys", hint: "Remove mirrored keys from this device", attrs: 'data-clear-keys="1"', danger: true })
        : "") +
      (syncOpts.onOpenPlugins
        ? menuRowHtml({ icon: "🧩", label: "Cloud agent plugins", hint: "Copilot, Codex, Devin, Jules, OpenHands", attrs: 'data-cloud-plugins="1"', chevron: true })
        : "")
    : "";
  openSheet(
    sheetHeadHtml({
      title: "Cloud mode",
      back: true,
      subtitle: "Local never uses cloud agents or APIs",
    }) +
      rows +
      syncRow,
    {
      key: "cloudmode",
      redraw: () => showCloudModeSheet(current, onPick, confirmEveryTime, syncOpts),
    },
  );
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
        sheetHeadHtml({ title: `Turn on ${CLOUD_MODES.find((m) => m.id === next).label}?`, back: true }) +
          `<p class="hint">Cloud and Auto spend your cloud provider tokens. Each turn bills your cloud accounts, not the PC host.</p>` +
          menuRowHtml({ icon: "✅", label: "Turn on", className: "on", attrs: `data-confirm="yes" data-target="${esc(next)}"` }) +
          menuRowHtml({ icon: "↩️", label: `Keep ${CLOUD_MODES.find((m) => m.id === current).label}`, attrs: 'data-confirm="no"' }),
        { key: "cloudmode-confirm", redraw: () => showCloudModeSheet(current, onPick, confirmEveryTime, syncOpts) },
      );
      return;
    }
    void playHaptic(hapticKindFor("select"));
    onPick?.(next);
    showCloudModeSheet(next, onPick, confirmEveryTime, syncOpts);
  };
}
