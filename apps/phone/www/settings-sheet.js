/** Settings sheet (gear, top right) and the send-mode sheet (message box). */
import { closeSheet, openSheet } from "./shell.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Everything that used to sit in the header: repo, legs, history, new chat, preset and model.
 * Each action closes the sheet first, then calls back.
 */
export function showSettingsSheet(opts) {
  const {
    repoName = "",
    presetName = "Auto",
    manual = false,
    modelName = "",
    onRepo,
    onLegs,
    onHistory,
    onNew,
    onPreset,
    onModel,
    themeId = "cyberpunk",
    themeName = "Cyberpunk",
    onTheme,
  } = opts || {};
  const row = (act, label, hint = "") =>
    `<button type="button" class="opt" data-act="${act}"><span class="lbl">${esc(label)}</span>${hint ? `<span class="hint">${esc(hint)}</span>` : ""}</button>`;
  openSheet(
    `<h3>Settings</h3>` +
      row("repo", "Repo", repoName || "not locked") +
      row("legs", "Legs", "agent sources and status") +
      row("history", "History", "older chats in this repo") +
      row("new", "New chat", "start clean in the locked repo") +
      row("preset", "Routing", presetName) +
      row("theme", "Theme", themeName) +
      (manual ? row("model", "Model", modelName) : "") +
      `<button type="button" class="opt" data-close>Close</button>`,
  );
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-act],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    const handlers = {
      repo: onRepo,
      legs: onLegs,
      history: onHistory,
      new: onNew,
      preset: onPreset,
      model: onModel,
      theme: () => showThemeSheet(themeId, onTheme),
    };
    closeSheet();
    handlers[t.dataset.act]?.();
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
  openSheet(`<h3>While the agent is running</h3>${rows}<button type="button" class="opt" data-close>Close</button>`);
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-mode],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    onPick?.(t.dataset.mode);
    closeSheet();
  };
}

/** Theme picker. Cyberpunk is the default; Professional is the plain dark look for work. */
export const THEMES = {
  cyberpunk: { label: "Cyberpunk", hint: "Neon blue and purple, yellow accents, monospace everywhere." },
  hacker: { label: "Hacker", hint: "Green on black, the live-feed terminal look." },
  professional: { label: "Professional", hint: "Plain dark, the VS Code palette, no glow." },
};

export function showThemeSheet(current, onPick) {
  const rows = Object.entries(THEMES)
    .map(
      ([id, t]) =>
        `<button type="button" class="opt${id === current ? " on" : ""}" data-theme-pick="${id}"><span class="lbl">${esc(t.label)}${id === current ? " ✓" : ""}</span><span class="hint">${esc(t.hint)}</span></button>`,
    )
    .join("");
  openSheet(`<h3>Theme</h3>${rows}<button type="button" class="opt" data-close>Close</button>`);
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-theme-pick],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    onPick?.(t.dataset.themePick);
    closeSheet();
  };
}
