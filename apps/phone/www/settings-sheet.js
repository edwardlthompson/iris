/** Settings sheet (gear, top right) and the send-mode sheet (message box). */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { sortAlpha } from "./list-sort.js";
import { approvalRows } from "./approval-model.js";
import { hapticKindFor, playHaptic } from "./haptics.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Repo, History, Routing and Approvals live on the Chat tab's shortcut strip, so they are not repeated here.
 * Reload session is the reload button on the message box, Bots have their own tab, and Diff review lives on the Files tab.
 */

export function showSettingsSheet(opts) {
  const {
    manual = false,
    modelName = "",
    onLegs,
    onModel,
    themeId = "cyberpunk",
    themeName = "Cyberpunk",
    onTheme,
    onPermissions,
    remote = null,
    onRemoteAccess,
    releaseWatch = null,
    onReleaseWatch,
    vpnNote = null,
    onLadder,
    onRoutingLadder,
    onCosts,
    costsValue = "",
    onAutonomy,
    onTasks,
    onSearch,
    onVoice,
    onVoices,
    voicesValue = "",
    onImport,
    importValue = "",
    onBriefing,
    onGlossary,
    aboutValue = "",
    onAbout,
  } = opts || {};
  // One line per row: the label and its current value. What each row does sits in the guide block above them.
  const row = (act, label, value = "") =>
    `<button type="button" class="opt setRow" data-act="${act}"><span class="lbl">${esc(label)}</span>${value ? `<span class="val">${esc(value)}</span>` : ""}</button>`;
  const guide = [
    ["Legs", "agent sources and status", true],
    ["Theme", "the colours of the app", true],
    ["Model ladder", "75 models by score and cost", Boolean(onLadder)],
    ["Routing ladder", "models by tier and task", Boolean(onRoutingLadder)],
    ["Costs", "leaderboard, cap, savings", Boolean(onCosts)],
    ["Autonomy", "heartbeat, channels, SOUL, skills", Boolean(onAutonomy)],
    ["Tasks", "background shells and workers", Boolean(onTasks)],
    ["Search", "search all code and bot threads", Boolean(onSearch)],
    ["Voice", "duplex interruptible voice mode", Boolean(onVoice)],
    ["Voices", "local read-aloud voices", Boolean(onVoices)],
    ["Import", "pull CLIs, rules, MCP into Iris", Boolean(onImport)],
    ["Briefing", "workspace summary, diffs and checks", Boolean(onBriefing)],
    ["Glossary", "what each slash command does", Boolean(onGlossary)],
    ["Remote access", "reach this PC off the Wi-Fi", Boolean(onRemoteAccess)],
    ["Release watch", "a GitHub release, celebrated once", Boolean(onReleaseWatch)],
    ["Permissions", "notifications and background", Boolean(onPermissions)],
    ["Model", "the model a manual route uses", Boolean(manual)],
    ["About", "version, changelog, updates, donate", Boolean(onAbout)],
  ];
  const lines = guide
    .filter(([, , shown]) => shown)
    .map(([name, what]) => `<div class="setLine"><b>${esc(name)}</b> ${esc(what)}</div>`)
    .join("");
  openSheet(
    `<h3>Settings</h3>` +
      (vpnNote ? `<p class="hint">${esc(vpnNote)}</p>` : "") +
      `<div class="setGuide">${lines}</div>` +
      row("legs", "Legs") +
      row("theme", "Theme", themeName) +
      (onLadder ? row("ladder", "Model ladder") : "") +
      (onRoutingLadder ? row("routing-ladder", "Routing ladder") : "") +
      (onCosts ? row("costs", "Costs", costsValue || "Set a cap") : "") +
      (onAutonomy ? row("autonomy", "Autonomy") : "") +
      (onTasks ? row("tasks", "Tasks") : "") +
      (onSearch ? row("search", "Search") : "") +
      (onVoice ? row("voice", "Voice") : "") +
      (onVoices ? row("voices", "Voices", voicesValue || "Device voice") : "") +
      (onImport ? row("import", "Import", importValue || "Scan this PC") : "") +
      (onBriefing ? row("briefing", "Workspace briefing") : "") +
      (onGlossary ? row("glossary", "Glossary") : "") +
      (onRemoteAccess ? row("remote", "Remote access", remote?.hint || "Checking…") : "") +
      (onReleaseWatch ? row("release", "Release watch", releaseWatch?.on ? "On · tap to turn off" : "Off · tap to turn on") : "") +
      (onPermissions ? row("perms", "Permissions") : "") +
      (manual ? row("model", "Model", modelName) : "") +
      (onAbout ? row("about", "About", aboutValue) : "") +
      `${closeButtonHtml()}`,
  );
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-act],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    const handlers = {
      legs: onLegs,
      model: onModel,
      theme: () => showThemeSheet(themeId, onTheme),
      ladder: onLadder,
      "routing-ladder": onRoutingLadder,
      costs: onCosts,
      autonomy: onAutonomy,
      tasks: onTasks,
      search: onSearch,
      voice: onVoice,
      voices: onVoices,
      import: onImport,
      briefing: onBriefing,
      glossary: () => onGlossary?.(),
      perms: onPermissions,
      // The row turns remote access on when it is off, and off when it is on.
      remote: () => onRemoteAccess?.(remote?.on !== true),
      // The release watch asks GitHub about this PC's repos, so it is a switch the owner turns on (row 52).
      release: () => onReleaseWatch?.(releaseWatch?.on !== true),
      about: onAbout,
    };
    // The sheet stays open: the person backs out with Back or Esc (row 74).
    handlers[t.dataset.act]?.();
  };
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
  openSheet(`<h3>Approvals</h3>${note}${rows}${closeButtonHtml()}`);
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
  openSheet(`<h3>While the agent is running</h3>${rows}${closeButtonHtml()}`);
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
  professional: { label: "Professional", hint: "Plain dark, the VS Code palette, no glow." },
};

export function showThemeSheet(current, onPick) {
  const rows = sortAlpha(Object.entries(THEMES), ([, t]) => t.label)
    .map(
      ([id, t]) =>
        `<button type="button" class="opt${id === current ? " on" : ""}" data-theme-pick="${id}"><span class="lbl">${esc(t.label)}${id === current ? " ✓" : ""}</span><span class="hint">${esc(t.hint)}</span></button>`,
    )
    .join("");
  openSheet(`<h3>Theme</h3>${rows}${closeButtonHtml()}`);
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
