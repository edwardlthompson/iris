/** Composer tool sheets: Legs, History, Preset, Model, Usage. */
import { agDialIndicators, agDialLabel } from "./ag-dial.js";
import { closeButtonHtml } from "./close-button.js";
import { manualModels } from "./model-picker.js";
import { cleanDisabledTiers, tierChecklist, toggleTier } from "./routing-tiers-model.js";
import {
  DEFAULT_SOURCE_ORDER,
  LEG_ORDER_AUTO_KEY,
  LEG_ORDER_KEY,
  cleanSourceOrder,
  firstChoicesHtml,
  moveVisibleSource,
  reorderVisibleSourceDrop,
  setSourceOrderDragging,
  sourceLabel,
  sourceOrderListHtml,
  visibleSourceOrder,
} from "./routing-source-order-model.js";
import { closeSheet, openSheet } from "./shell.js";
import { staleLabel, staleTooltip } from "./usage-stale.js";
import { historySheetHtml } from "./history-handoff.js";
import { repoMenuHtml, repoSwitcherHtml, toggleFavoriteRepo } from "./repo-switcher.js";
import { hiddenLegIdsFromStorage, installCancelHtml, installFinishedView, legsListHtml } from "./legs-list-model.js";
import { validateReplitUrlClient } from "./replit-handoff.js";
import {
  PROGRAM_SORT_OPTIONS,
  loadProgramSort,
  remainingPct,
  saveProgramSort,
  sortAlpha,
  sortPrograms,
} from "./list-sort.js";

const PRESETS = [
  { id: "auto", label: "Auto", hint: "Pick the model from the task" },
  { id: "manual", label: "Manual", hint: "Pick any model yourself" },
  { id: "savings", label: "Savings", hint: "Under $1.50 per M output tokens (AA)" },
  { id: "balanced", label: "Balanced", hint: "$1.50 to $4.99 per M output tokens (AA)" },
  { id: "expensive", label: "Expensive", hint: "$5.00 and up per M output tokens (AA)" },
];

/** Grok ladder fallback when host has not sent inventory yet. No scores here: the host's AA scores decide the order. */
export const GROK_MODELS = [
  { id: "grok-4.7:xhigh", label: "Grok 4.7 · xhigh", effort: "xhigh" },
  { id: "grok-4.7:high", label: "Grok 4.7 · high", effort: "high" },
  { id: "grok-4.7:medium", label: "Grok 4.7 · medium", effort: "medium" },
  { id: "grok-4.7:low", label: "Grok 4.7 · low", effort: "low" },
];

const PRESET_MODEL = {
  savings: "grok-4.7:low",
  balanced: "grok-4.7:medium",
  expensive: "grok-4.7:xhigh",
};

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Sheet pick binder — never {once:true} on empty taps (that ate Manual clicks). */
function bindSheet(attr, onPick, { onAct } = {}) {
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  if (sheet._irisPick) sheet.removeEventListener("click", sheet._irisPick);
  const h = (ev) => {
    const act = ev.target.closest("[data-act]");
    if (act && onAct) {
      onAct(act.getAttribute("data-act"), () => sheet.removeEventListener("click", h));
      return;
    }
    if (ev.target.closest("[data-close]")) return;
    const row = ev.target.closest(`[${attr}]`);
    if (!row || row.disabled || row.classList.contains("locked")) return;
    sheet.removeEventListener("click", h);
    closeSheet();
    onPick?.(row.getAttribute(attr));
  };
  sheet._irisPick = h;
  sheet.addEventListener("click", h);
}

export function presetLabel(id) {
  return PRESETS.find((p) => p.id === id)?.label || id || "Balanced";
}

export function isManual(preset) {
  return preset === "manual";
}

export function modelShortLabel(id) {
  const hit = GROK_MODELS.find((m) => m.id === id);
  if (hit) return `Grok · ${hit.effort}`;
  if (!id) return "model";
  const s = String(id);
  if (s.startsWith("ag:")) return `AG · ${s.slice(3).replace(/-/g, " ").replace(/:/g, " ")}`;
  if (s.startsWith("pool:")) {
    const raw = s.slice(5);
    return raw.startsWith("venice/") ? `Venice · ${raw.slice(7)}` : raw;
  }
  if (s.startsWith("claude:")) return `Claude · ${s.slice(7)}`;
  if (s.startsWith("codex:")) return `Codex · ${s.slice(6)}`;
  const m = /:(low|medium|high|xhigh)$/i.exec(s);
  return m ? `Grok · ${m[1].toLowerCase()}` : s;
}

/** The model a tier mode would highlight (before/after Stage1). */
export function autoModelForPreset(preset, lastAuto, _activeLeg, models) {
  if (lastAuto && preset === "auto") return lastAuto;
  const funded = (models || []).filter((m) => (m.remainingPct ?? 100) > 0);
  if (preset === "auto") {
    funded.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    return funded[0]?.id || "";
  }
  const exact = funded.filter((m) => m.level === preset).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
  if (exact) return exact.id;
  return PRESET_MODEL[preset] || PRESET_MODEL.balanced;
}

let localSortCol = "aa";
let localSortDir = "desc";
// The Hide too big toggle beside the sort chips. Off shows every local model, on hides the ones too big for this PC.
let localHideTooBig = false;
// The Disable no AA score toggle: a local model with no AA score cannot be installed while it is on.
let localNoScoreOff = false;
// The Collapse idle toggle: legs and local models that are neither connected nor installed fold into one line.
let localCollapseIdle = false;
// The Show control on that line: on, the folded legs and local models are listed again.
let localShowIdle = false;
// The legs the owner hid. A hidden leg is disconnected in Iris, so routing skips it, and it leaves the list until Show hidden legs.
const HIDDEN_LEGS_KEY = "iris.hiddenLegs";
let hiddenLegIds = loadHiddenLegIds();
let localShowHidden = false;
function loadHiddenLegIds() {
  try {
    return hiddenLegIdsFromStorage(localStorage.getItem(HIDDEN_LEGS_KEY));
  } catch {
    return [];
  }
}
function saveHiddenLegIds() {
  try {
    localStorage.setItem(HIDDEN_LEGS_KEY, JSON.stringify(hiddenLegIds));
  } catch {
    /* storage is off: the hidden list lasts until the page reloads */
  }
}

export function showLegsSheet(
  legs,
  {
    activeLeg,
    preset = "auto",
    localModels = [],
    onAdd,
    onInstallLocal,
    onUninstallLocal,
    onDisconnect,
    onConnect,
    replitState = null,
    replitError = "",
    onReplitSave,
  } = {},
) {
  const sheetBefore = document.getElementById("sheet");
  const prevScroll =
    sheetBefore?.classList.contains("open") && sheetBefore.querySelector("[data-leg]")
      ? sheetBefore.scrollTop
      : 0;
  const autoMode = preset !== "manual";
  // One list: every leg, then the local models, each row built by legs-list-model.js.
  const listHtml = legsListHtml({
    legs,
    localModels,
    autoMode,
    activeLeg,
    localSortCol,
    localSortDir,
    hideTooBig: localHideTooBig,
    noScoreOff: localNoScoreOff,
    collapseIdle: localCollapseIdle,
    showIdle: localShowIdle,
    hiddenLegIds,
    showHidden: localShowHidden,
    replitState,
    replitError,
  });
  openSheet(`<h3>Legs</h3>${listHtml}${closeButtonHtml()}`);
  if (prevScroll > 0) {
    const s = document.getElementById("sheet");
    if (s) s.scrollTop = prevScroll;
  }
  bindSheet("data-leg", onAdd);
  // These controls keep the sheet open, so they are bound here rather than through bindSheet, which closes it.
  const sheetEl = document.getElementById("sheet");
  sheetEl?.querySelectorAll("[data-leg-disconnect]").forEach((b) =>
    b.addEventListener("click", () => {
      // Two taps, like removing a local model: the first arms the button, the second disconnects.
      if (b.dataset.armed !== "1") {
        b.dataset.armed = "1";
        b.classList.add("armed");
        b.textContent = "Tap again";
        return;
      }
      onDisconnect?.(b.getAttribute("data-leg-disconnect"));
    }),
  );
  sheetEl?.querySelectorAll("[data-leg-connect]").forEach((b) =>
    b.addEventListener("click", () => onConnect?.(b.getAttribute("data-leg-connect"))),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-local-sort]").forEach((th) =>
    th.addEventListener("click", () => {
      const col = th.getAttribute("data-local-sort");
      if (!col) return;
      if (localSortCol === col) localSortDir = localSortDir === "desc" ? "asc" : "desc";
      else {
        localSortCol = col;
        localSortDir = "desc";
      }
      showLegsSheet(legs, {
        activeLeg,
        preset,
        localModels,
        onAdd,
        onInstallLocal,
        onUninstallLocal,
        onDisconnect,
        onConnect,
        replitState,
        replitError,
        onReplitSave,
      });
    }),
  );
  const rerenderLegs = () =>
    showLegsSheet(legs, {
      activeLeg,
      preset,
      localModels,
      onAdd,
      onInstallLocal,
      onUninstallLocal,
      onDisconnect,
      onConnect,
      replitState,
      replitError,
      onReplitSave,
    });
  sheetEl?.querySelectorAll("[data-replit-save]").forEach((b) =>
    b.addEventListener("click", () => {
      const mode = sheetEl.querySelector("#replitModeSel")?.value || "free";
      const rawUrl = sheetEl.querySelector("#replitUrlInp")?.value || "";
      const errEl = sheetEl.querySelector("[data-replit-err]");
      const checked = validateReplitUrlClient(rawUrl);
      if (rawUrl.trim() && checked === null) {
        if (errEl) {
          errEl.textContent = "Use an https:// URL on replit.com, .replit.app, or .replit.dev.";
          errEl.style.color = "#f87171";
          errEl.hidden = false;
        }
        return;
      }
      onReplitSave?.({ mode, workspaceUrl: checked ?? "" });
    }),
  );
  // Hide disconnects the leg in Iris, so routing skips it, then takes it off the list. Restore only lifts the hide.
  document.getElementById("sheet")?.querySelectorAll("[data-leg-hide]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = b.getAttribute("data-leg-hide");
      if (!id) return;
      hiddenLegIds = [...new Set([...hiddenLegIds, id])];
      saveHiddenLegIds();
      onDisconnect?.(id);
      rerenderLegs();
    }),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-leg-restore]").forEach((b) =>
    b.addEventListener("click", () => {
      hiddenLegIds = hiddenLegIds.filter((id) => id !== b.getAttribute("data-leg-restore"));
      saveHiddenLegIds();
      rerenderLegs();
    }),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-show-hidden]").forEach((b) =>
    b.addEventListener("click", () => {
      localShowHidden = !localShowHidden;
      rerenderLegs();
    }),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-no-score-off]").forEach((b) =>
    b.addEventListener("click", () => {
      localNoScoreOff = !localNoScoreOff;
      showLegsSheet(legs, {
        activeLeg,
        preset,
        localModels,
        onAdd,
        onInstallLocal,
        onUninstallLocal,
        onDisconnect,
        onConnect,
        replitState,
        replitError,
        onReplitSave,
      });
    }),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-idle-show]").forEach((b) =>
    b.addEventListener("click", () => {
      localShowIdle = !localShowIdle;
      rerenderLegs();
    }),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-collapse-idle]").forEach((b) =>
    b.addEventListener("click", () => {
      localCollapseIdle = !localCollapseIdle;
      localShowIdle = false;
      showLegsSheet(legs, {
        activeLeg,
        preset,
        localModels,
        onAdd,
        onInstallLocal,
        onUninstallLocal,
        onDisconnect,
        onConnect,
        replitState,
        replitError,
        onReplitSave,
      });
    }),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-hide-too-big]").forEach((b) =>
    b.addEventListener("click", () => {
      localHideTooBig = !localHideTooBig;
      showLegsSheet(legs, {
        activeLeg,
        preset,
        localModels,
        onAdd,
        onInstallLocal,
        onUninstallLocal,
        onDisconnect,
        onConnect,
        replitState,
        replitError,
        onReplitSave,
      });
    }),
  );
  document.getElementById("sheet")?.querySelectorAll("[data-install-local]").forEach((b) =>
    b.addEventListener("click", () => onInstallLocal?.(b.getAttribute("data-install-local"))),
  );
  // Removing a model is two taps: the first arms the button, the second removes it.
  document.getElementById("sheet")?.querySelectorAll("[data-uninstall-local]").forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.armed !== "1") {
        b.dataset.armed = "1";
        b.classList.add("armed");
        b.textContent = "Tap again";
        return;
      }
      b.disabled = true;
      b.textContent = "Removing…";
      onUninstallLocal?.(b.getAttribute("data-uninstall-local"));
    }),
  );
}

/** Dedicated centered modal pop-up with visible progress bars, elapsed timer, and verbose live log. */
export function showLocalInstallModal(modelId, { onCancel } = {}) {
  openSheet(
    `<div style="max-width:540px;margin:24px auto;padding:20px;border-radius:14px;background:var(--panel,#0f172a);border:1px solid rgba(56,189,248,.4);box-shadow:0 20px 50px rgba(0,0,0,.6)">` +
      `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px">` +
      `<h3 style="margin:0;display:flex;align-items:center;gap:8px"><span id="installDot" class="runDot"></span><span id="installTitle" data-model="${esc(modelId)}">Installing ${esc(modelId)}</span></h3>` +
      `<span id="installElapsed" style="font-size:12px;opacity:.75;font-variant-numeric:tabular-nums">0s</span>` +
      `</div>` +
      `<div style="margin-bottom:14px">` +
      `<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px"><b>1. Ollama Manager</b><span id="mgrPct">0%</span></div>` +
      `<div style="height:12px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden"><div id="mgrFill" style="height:100%;width:4%;background:linear-gradient(90deg,#38bdf8,#818cf8);transition:width .25s ease"></div></div>` +
      `<div id="mgrStatus" style="font-size:12px;opacity:.85;margin-top:4px">Checking Ollama runtime…</div>` +
      `</div>` +
      `<div style="margin-bottom:14px">` +
      `<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px"><b>2. Model (${esc(modelId)})</b><span id="mdlPct">0%</span></div>` +
      `<div style="height:12px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden"><div id="mdlFill" style="height:100%;width:0%;background:linear-gradient(90deg,#34d399,#2ea8ff);transition:width .25s ease"></div></div>` +
      `<div id="mdlStatus" style="font-size:12px;opacity:.85;margin-top:4px">Queued until Ollama is ready…</div>` +
      `</div>` +
      `<div style="font-size:11px;text-transform:uppercase;letter-spacing:.05em;opacity:.7;margin-bottom:4px">Live Install Log</div>` +
      `<pre id="installLog" style="height:170px;overflow-y:auto;background:rgba(2,6,23,.9);border:1px solid rgba(148,163,184,.28);border-radius:8px;padding:10px;font-size:11px;line-height:1.45;color:#cbd5e1;margin:0 0 12px;white-space:pre-wrap">[start] Preparing local install for ${esc(modelId)}…</pre>` +
      `${installCancelHtml(modelId)}${closeButtonHtml()}` +
      `</div>`,
  );
  // Cancel stops this model's pull on the host. The host reports the result back as an install message.
  document.querySelector("[data-cancel-install]")?.addEventListener("click", (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    b.textContent = "Cancelling…";
    onCancel?.(modelId);
  });
  const startedAt = Date.now();
  const timer = setInterval(() => {
    const el = document.getElementById("installElapsed");
    if (!el || !document.getElementById("installLog") || el.dataset.done) {
      clearInterval(timer);
      return;
    }
    el.textContent = `${Math.floor((Date.now() - startedAt) / 1000)}s`;
  }, 1000);
}

/**
 * Applies the host's answer to the install window if it is still open: the title, the model bar, the status and log,
 * the elapsed timer, and the Cancel button, which goes away for good. The window stays open until the owner closes it.
 */
export function finishLocalInstallModal(msg) {
  const log = document.getElementById("installLog");
  if (!log) return;
  const view = installFinishedView(msg);
  document.getElementById("installDot")?.remove();
  const title = document.getElementById("installTitle");
  if (title) title.textContent = `${view.headline} ${title.dataset.model || ""}`.trim();
  if (view.barPct != null) {
    const fill = document.getElementById("mdlFill");
    const pct = document.getElementById("mdlPct");
    if (fill) fill.style.width = `${view.barPct}%`;
    if (pct) pct.textContent = `${view.barPct}%`;
  }
  const status = document.getElementById("mdlStatus");
  if (status) status.textContent = view.status;
  const ts = new Date().toLocaleTimeString([], { hour12: false });
  log.textContent += `\n[${ts}] ${view.headline}: ${view.status}`;
  log.scrollTop = log.scrollHeight;
  document.querySelector("[data-cancel-install]")?.remove();
  const elapsed = document.getElementById("installElapsed");
  if (elapsed && view.stopTimer) elapsed.dataset.done = "1";
}

export const LEG_WIZARDS = {
  venice: {
    title: "Venice + LiteLLM + OpenCode (Recommended)",
    desc: "One credit pool for Claude, Gemini, Grok, DeepSeek, Qwen, GLM, Kimi, and MiniMax M3/M4 — 0% gateway fee and real usage tracking.",
    links: [
      ["1. Open Venice", "https://venice.ai"],
      ["API Key Guide", "https://docs.venice.ai/guides/getting-started/generating-api-key"],
      ["LiteLLM Docs", "https://docs.litellm.ai/docs/proxy/quick_start"],
      ["OpenCode Docs", "https://opencode.ai/docs"],
    ],
    referral: ["Optional: Venice Referral Program", "https://veniceaihelp.zendesk.com/hc/en-gb/articles/4530102972447-Venice-Referral-Program-How-does-it-work"],
    envVar: "VENICE_API_KEY",
    autoVenice: true,
    commands: [
      ["Install LiteLLM (auto-run by Iris)", 'uv tool install "litellm[proxy]"'],
      ["Install OpenCode (already installed)", "npm install -g opencode-ai"],
    ],
  },
  codex: {
    title: "OpenAI Codex CLI",
    desc: "Headless OpenAI CLI supporting GPT-5.x and o-series models without keeping a window open.",
    links: [
      ["OpenAI Codex GitHub", "https://github.com/openai/codex"],
      ["OpenAI API Keys", "https://platform.openai.com/api-keys"],
    ],
    envVar: "OPENAI_API_KEY",
    commands: [
      ["Install Codex CLI", "npm install -g @openai/codex"],
      ["Sign in with ChatGPT Plus/Pro", "codex login"],
    ],
  },
  opencode: {
    title: "OpenCode (DeepSeek)",
    desc: "Recommended headless CLI for DeepSeek via ACP — no desktop window required.",
    links: [
      ["OpenCode Docs", "https://opencode.ai/docs"],
      ["DeepSeek API Keys", "https://platform.deepseek.com/api_keys"],
    ],
    envVar: "DEEPSEEK_API_KEY",
    commands: [
      ["Install OpenCode", "npm install -g opencode-ai"],
      ["Verify headless ACP", "opencode --version"],
    ],
  },
  aider: {
    title: "Aider (DeepSeek)",
    desc: "Headless git-native coding CLI supporting DeepSeek models.",
    links: [
      ["Aider Docs", "https://aider.chat"],
      ["DeepSeek API Keys", "https://platform.deepseek.com/api_keys"],
    ],
    envVar: "DEEPSEEK_API_KEY",
    commands: [
      ["Install Aider", "pip install aider-chat"],
      ["Verify Aider", "aider --version"],
    ],
  },
  cline: {
    title: "Cline CLI (DeepSeek)",
    desc: "Headless Cline CLI agent supporting DeepSeek models.",
    links: [
      ["Cline Docs", "https://cline.bot"],
      ["DeepSeek API Keys", "https://platform.deepseek.com/api_keys"],
    ],
    envVar: "DEEPSEEK_API_KEY",
    commands: [
      ["Install Cline CLI", "npm install -g cline"],
      ["Verify Cline", "cline --version"],
    ],
  },
  claude: {
    title: "Claude Code CLI",
    desc: "Anthropic's official headless coding CLI (Claude Opus / Sonnet / Haiku).",
    links: [["Claude Code Docs", "https://claude.ai/code"]],
    commands: [
      ["Install Claude Code", "npm install -g @anthropic-ai/claude-code"],
      ["Sign in", "claude login"],
    ],
  },
  cursor: {
    title: "Cursor CLI",
    desc: "Headless Cursor agent over ACP.",
    links: [["Cursor Docs", "https://cursor.com"]],
    commands: [["Sign in via Cursor CLI", "cursor agent login"]],
  },
  antigravity: {
    title: "Antigravity CLI",
    desc: "Headless Google Antigravity CLI (Gemini Pro / Flash models).",
    links: [["Antigravity Docs", "https://antigravity.google"]],
    commands: [["Check Antigravity CLI", "agy --version"]],
  },
  grok: {
    title: "Grok Build CLI",
    desc: "Headless xAI Grok Build CLI.",
    links: [["xAI Console", "https://console.x.ai"]],
    envVar: "XAI_API_KEY",
    commands: [["Check Grok Build", "grok --version"]],
  },
  kiro: {
    title: "Kiro CLI",
    desc: "Kiro's headless agent over ACP. Sign in with kiro-cli login, or paste a Kiro API key.",
    links: [["Kiro CLI docs", "https://kiro.dev/docs/cli/"]],
    envVar: "KIRO_API_KEY",
    commands: [
      ["Install Kiro CLI (Windows)", "irm 'https://cli.kiro.dev/install.ps1' | iex"],
      ["Install Kiro CLI (macOS or Linux)", "curl -fsSL https://cli.kiro.dev/install | bash"],
      ["Sign in", "kiro-cli login"],
    ],
  },
  fx: {
    title: "fx",
    desc: "fx's headless agent over ACP, on its own backends. fx has no Windows installer, so install it on macOS or Linux.",
    links: [["fx", "https://fx.sh"]],
    commands: [
      ["Install fx (macOS or Linux)", "curl -fsSL https://fx.sh/setup.sh | bash"],
      ["Sign in", "fx login"],
    ],
  },
  copilot: {
    title: "GitHub Copilot CLI",
    desc: "Copilot's headless agent over ACP. Sign in with copilot login, or paste a GitHub token that has Copilot access.",
    links: [["Copilot CLI sign-in", "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli"]],
    envVar: "COPILOT_GITHUB_TOKEN",
    commands: [
      ["Install Copilot CLI", "npm install -g @github/copilot"],
      ["Sign in", "copilot login"],
    ],
  },
  pi: {
    title: "Pi",
    desc: "Pi's coding agent, run through the pi-acp adapter. Sign in inside Pi with /login. Needs Node.js 22.19 or newer.",
    links: [["Pi", "https://pi.dev"]],
    commands: [
      ["Install Pi", "npm install -g --ignore-scripts @earendil-works/pi-coding-agent"],
      ["Install the pi-acp adapter", "npm install -g pi-acp@0.0.36"],
      ["Sign in", "pi, then /login"],
    ],
  },
};

export function updateWizardStatus(msg) {
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  const setDot = (id, ok, detail) => {
    const row = sheet.querySelector(`#${id}`);
    if (!row) return;
    const dot = row.querySelector(".wizDot");
    if (dot) dot.style.background = ok ? "var(--ok, #3fb950)" : "var(--bad, #f44747)";
    const sub = row.querySelector(".wizSub");
    if (sub && detail != null) sub.textContent = detail;
  };
  const s = msg?.stack;
  if (s) {
    const litellmOk = Boolean(s.litellmInstalled || s.litellmRunning);
    const opencodeOk = Boolean(s.opencodeInstalled);
    setDot("wizRowVenice", s.veniceKey, s.veniceKey ? "Connected" : "Paste key below");
    setDot(
      "wizRowLitellm",
      litellmOk,
      s.litellmRunning ? "Running on :4000" : s.litellmInstalled ? "Installed" : "Not installed yet",
    );
    setDot(
      "wizRowOpencode",
      opencodeOk,
      opencodeOk
        ? s.opencodeConfigured
          ? "Installed & configured"
          : "Installed"
        : "Not installed yet",
    );
    // Hide install copy boxes for tools that are already installed.
    const cmd0 = sheet.querySelector('[data-wiz-cmd="0"]');
    if (cmd0) cmd0.hidden = litellmOk;
    const cmd1 = sheet.querySelector('[data-wiz-cmd="1"]');
    if (cmd1) cmd1.hidden = opencodeOk;
  }
  if (typeof msg?.ok === "boolean") {
    const box = sheet.querySelector("#obVeniceStatus");
    if (box) {
      if (msg.ok) {
        const list = Array.isArray(msg.steps) ? msg.steps.map((x) => `✓ ${x}`).join(" · ") : "Saved!";
        box.style.color = "var(--ok, #3fb950)";
        box.textContent = `✓ Success! ${list}`;
      } else {
        box.style.color = "var(--bad, #f44747)";
        box.textContent = `✕ Failed: ${msg.error || "Check your key and try again."}`;
      }
    }
  }
}

export function showAddWizard(leg, { send } = {}) {
  const id = String(leg?.id || "").toLowerCase();
  const w = LEG_WIZARDS[id] || {
    title: leg?.label || leg?.id || "Setup leg",
    desc: leg?.setup || "Configure this leg on the host, then Refresh.",
    links: [],
    commands: [],
  };
  const linksHtml = (w.links || [])
    .map(([lbl, href]) => `<a class="obBtn" href="${esc(href)}" target="_blank" rel="noopener">${esc(lbl)}</a>`)
    .join("");
  const cmdsHtml = (w.commands || [])
    .map(
      ([lbl, cmd], i) =>
        `<div data-wiz-cmd="${i}" style="margin:6px 0;padding:8px 10px;border-radius:8px;background:var(--ctl,#2d2d2d);border:1px solid var(--line,#3c3c3c)">` +
        `<div style="font-size:12px;opacity:.75;margin-bottom:4px">${esc(lbl)}</div>` +
        `<div style="display:flex;gap:6px;align-items:center"><code style="flex:1;min-width:0;overflow-x:auto;font-size:12px">${esc(cmd)}</code>` +
        `<button type="button" class="obBtn" data-wiz-copy="${i}">Copy</button></div></div>`,
    )
    .join("");
  const keyHtml = w.envVar
    ? `<div style="margin:10px 0;padding:10px;border-radius:8px;border:1px solid var(--accent,#0e639c);background:rgba(14,99,156,.12)">` +
      `<div style="font-size:12.5px;font-weight:600;margin-bottom:6px">${w.autoVenice ? "Paste Venice API Key — Iris handles LiteLLM + OpenCode automatically" : `Paste ${esc(w.envVar)} — Iris saves it on your PC`}</div>` +
      `<div style="display:flex;gap:6px;align-items:center">` +
      `<input id="wizKeyInput" type="password" placeholder="${esc(w.envVar)}" autocomplete="off" style="flex:1;min-width:0;padding:6px 8px;font-size:13px">` +
      `<button type="button" class="obBtn primary" id="wizKeyBtn">${w.autoVenice ? "Set up automatically" : "Save on PC"}</button>` +
      `</div><div id="obVeniceStatus" class="hint" style="margin-top:6px" aria-live="polite"></div></div>`
    : "";
  const refHtml = w.referral
    ? `<p class="hint" style="opacity:.75">Optional (never required): <a href="${esc(w.referral[1])}" target="_blank" rel="noopener">${esc(w.referral[0])}</a></p>`
    : "";

  const dotStyle = "display:inline-block;width:10px;height:10px;border-radius:50%;flex:none;background:var(--bad,#f44747)";
  const stackHtml = w.autoVenice
    ? `<style>@keyframes irisSpin{to{transform:rotate(360deg)}}.wizSpin{display:inline-block;width:12px;height:12px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:irisSpin .7s linear infinite;vertical-align:middle;margin-right:6px}</style>` +
      `<div style="margin:8px 0;padding:8px 10px;border-radius:8px;background:var(--ctl,#2d2d2d);border:1px solid var(--line,#3c3c3c);font-size:13px">` +
      `<div id="wizRowVenice" style="display:flex;align-items:center;gap:8px;padding:4px 0"><span class="wizDot" style="${dotStyle}"></span><b>Venice API Key</b><span class="wizSub" style="margin-left:auto;opacity:.75">Checking…</span></div>` +
      `<div id="wizRowLitellm" style="display:flex;align-items:center;gap:8px;padding:4px 0"><span class="wizDot" style="${dotStyle}"></span><b>LiteLLM Proxy</b><span class="wizSub" style="margin-left:auto;opacity:.75">Checking…</span></div>` +
      `<div id="wizRowOpencode" style="display:flex;align-items:center;gap:8px;padding:4px 0"><span class="wizDot" style="${dotStyle}"></span><b>OpenCode CLI</b><span class="wizSub" style="margin-left:auto;opacity:.75">Checking…</span></div>` +
      `</div>`
    : `<style>@keyframes irisSpin{to{transform:rotate(360deg)}}.wizSpin{display:inline-block;width:12px;height:12px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:irisSpin .7s linear infinite;vertical-align:middle;margin-right:6px}</style>`;

  const logoutHtml = w.envVar
    ? `<button type="button" class="opt" id="wizLogoutBtn" style="color:var(--bad,#f44747)"><span class="lbl">Log out / Remove ${esc(w.envVar)}</span></button>`
    : "";

  openSheet(
    `<h3>${esc(w.title)}</h3>` +
      `<p class="hint">${esc(w.desc)}</p>` +
      stackHtml +
      (linksHtml ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">${linksHtml}</div>` : "") +
      keyHtml +
      cmdsHtml +
      refHtml +
      logoutHtml +
      `<button type="button" class="opt" data-close><span class="lbl">Done</span></button>`,
  );
  if (w.autoVenice && typeof send === "function") {
    send({ type: "venice_status" });
  }

  const sheet = document.getElementById("sheet");
  sheet?.querySelectorAll("[data-wiz-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.getAttribute("data-wiz-copy"));
      const cmd = w.commands?.[idx]?.[1] || "";
      try {
        await navigator.clipboard.writeText(cmd);
        btn.textContent = "Copied!";
        setTimeout(() => (btn.textContent = "Copy"), 1500);
      } catch {
        btn.textContent = "Select & copy";
      }
    });
  });

  const keyBtn = sheet?.querySelector("#wizKeyBtn");
  keyBtn?.addEventListener("click", () => {
    const inp = sheet.querySelector("#wizKeyInput");
    const status = sheet.querySelector("#obVeniceStatus");
    const key = inp?.value?.trim() || "";
    if (!key) {
      if (status) status.textContent = `Paste your ${w.envVar} first.`;
      return;
    }
    if (typeof send !== "function") {
      if (status) status.textContent = "Not connected to your PC host yet.";
      return;
    }
    if (w.autoVenice) {
      if (status) {
        status.style.color = "var(--accent2, #8ec7ff)";
        status.innerHTML = `<span class="wizSpin"></span>Verifying Venice key &amp; configuring LiteLLM + OpenCode…`;
      }
      send({ type: "venice_setup", apiKey: key });
    } else {
      if (status) {
        status.style.color = "var(--accent2, #8ec7ff)";
        status.innerHTML = `<span class="wizSpin"></span>Saving ${esc(w.envVar)} on your PC…`;
      }
      send({ type: "save_leg_key", envVar: w.envVar, apiKey: key });
    }
    if (inp) inp.value = "";
  });

  const logoutBtn = sheet?.querySelector("#wizLogoutBtn");
  logoutBtn?.addEventListener("click", () => {
    const status = sheet.querySelector("#obVeniceStatus");
    if (typeof send !== "function") return;
    if (status) {
      status.style.color = "var(--muted, #aaa)";
      status.innerHTML = `<span class="wizSpin"></span>Logging out…`;
    }
    send({ type: "logout_leg", leg: id, envVar: w.envVar });
  });
}

export function showHistorySheet(conversations, activeId, { onPick, loading = false, error = "", repo = "" } = {}) {
  let filter = "all";
  const paint = () => {
    openSheet(historySheetHtml(conversations, activeId, { loading, error, repo, filter }));
    const sheet = document.getElementById("sheet");
    if (!sheet) return;
    if (sheet._irisPick) sheet.removeEventListener("click", sheet._irisPick);
    const h = (ev) => {
      const fBtn = ev.target.closest("[data-hist-filter]");
      if (fBtn) {
        filter = fBtn.getAttribute("data-hist-filter") || "all";
        paint();
        return;
      }
      if (ev.target.closest("[data-close]")) return closeSheet();
      const repoAct = ev.target.closest("[data-repo-act]");
      if (repoAct) {
        const act = repoAct.getAttribute("data-repo-act");
        sheet.removeEventListener("click", h);
        closeSheet();
        if (act) onRepoAction?.(act);
        return;
      }
      const row = ev.target.closest("[data-id]");
      if (!row || row.disabled) return;
      sheet.removeEventListener("click", h);
      closeSheet();
      onPick?.(row.getAttribute("data-id"));
    };
    sheet._irisPick = h;
    sheet.addEventListener("click", h);
  };
  paint();
}

export function showRepoSheet(repos, currentPath, { onPick, onClone, onCreate, onRepoAction } = {}) {
  let view = "menu";
  const paint = () => {
    openSheet(
      view === "list"
        ? repoSwitcherHtml(repos, currentPath, { showBack: true })
        : repoMenuHtml(repos, currentPath),
    );
    const sheet = document.getElementById("sheet");
    if (!sheet) return;
    if (sheet._irisPick) sheet.removeEventListener("click", sheet._irisPick);
    const filterInput = sheet.querySelector("#repoFilterInput");
    filterInput?.addEventListener("input", () => {
      const q = filterInput.value.trim().toLowerCase();
      sheet.querySelectorAll(".uxRepoRow").forEach((el) => {
        const name = el.getAttribute("data-repo-name") || "";
        el.hidden = Boolean(q && !name.includes(q));
      });
    });
    const h = (ev) => {
      if (ev.target.closest("#repoOpenListBtn")) {
        view = "list";
        paint();
        sheet.querySelector("#repoFilterInput")?.focus();
        return;
      }
      if (ev.target.closest("#repoBackBtn")) {
        view = "menu";
        paint();
        return;
      }
      const fav = ev.target.closest("[data-fav-repo]");
      if (fav) {
        ev.stopPropagation();
        toggleFavoriteRepo(fav.getAttribute("data-fav-repo"));
        paint();
        return;
      }
      if (ev.target.closest("#repoNewBtn")) {
        const form = sheet.querySelector("#repoCreateForm");
        if (form) {
          form.hidden = !form.hidden;
          if (!form.hidden) sheet.querySelector("#repoCreateName")?.focus();
        }
        return;
      }
      if (ev.target.closest("#repoCreateCancel")) {
        const form = sheet.querySelector("#repoCreateForm");
        if (form) form.hidden = true;
        return;
      }
      if (ev.target.closest("#repoCreateSubmit")) {
        const name = sheet.querySelector("#repoCreateName")?.value?.trim();
        if (!name) return;
        const description = sheet.querySelector("#repoCreateDesc")?.value?.trim() || "";
        const isPrivate = sheet.querySelector("#repoCreatePrivate")?.checked !== false;
        sheet.removeEventListener("click", h);
        closeSheet();
        onCreate?.({ name, description, private: isPrivate });
        return;
      }
      if (ev.target.closest("[data-close]")) return closeSheet();
      const repoAct = ev.target.closest("[data-repo-act]");
      if (repoAct) {
        const act = repoAct.getAttribute("data-repo-act");
        sheet.removeEventListener("click", h);
        closeSheet();
        if (act) onRepoAction?.(act);
        return;
      }
      const cloneBtn = ev.target.closest("[data-clone-slug]");
      if (cloneBtn) {
        const slug = cloneBtn.getAttribute("data-clone-slug");
        sheet.removeEventListener("click", h);
        closeSheet();
        if (slug) onClone?.(slug);
        return;
      }
      const row = ev.target.closest("[data-path]");
      if (!row || row.disabled) return;
      sheet.removeEventListener("click", h);
      closeSheet();
      onPick?.(row.getAttribute("data-path"));
    };
    sheet._irisPick = h;
    sheet.addEventListener("click", h);
  };
  paint();
}

/**
 * Routing menu: Auto or Manual on top, then a checklist of the tiers Auto may use. Ticking a tier saves at once and
 * leaves the sheet open; the last tier left on cannot be switched off.
 */
function loadSavedLegOrder() {
  try {
    return cleanSourceOrder(JSON.parse(globalThis.localStorage?.getItem(LEG_ORDER_KEY) || "null"));
  } catch {
    return [...DEFAULT_SOURCE_ORDER];
  }
}

function saveLegOrderLocal(next) {
  try {
    globalThis.localStorage?.setItem(LEG_ORDER_KEY, JSON.stringify(next));
  } catch {
    /* private/full storage: in-memory order still works for this session */
  }
}

function saveLegOrderAutoLocal(active) {
  try {
    globalThis.localStorage?.setItem(LEG_ORDER_AUTO_KEY, active ? "1" : "0");
  } catch {
    /* private/full storage: in-memory flag still works for this session */
  }
}

export function showPresetSheet(
  current,
  {
    onPick,
    disabledTiers = [],
    onTiers,
    legOrder,
    legOrderAuto,
    legs = [],
    models = [],
    onOrder,
    onOrderAuto,
  } = {},
) {
  let off = cleanDisabledTiers(disabledTiers);
  let order = cleanSourceOrder(legOrder ?? loadSavedLegOrder());
  let autoOrder =
    typeof legOrderAuto === "boolean"
      ? legOrderAuto
      : (() => {
          try {
            const raw = globalThis.localStorage?.getItem(LEG_ORDER_AUTO_KEY);
            if (raw === "1") return true;
            if (raw === "0") return false;
          } catch {
            /* ignore storage read errors */
          }
          return order.join() === DEFAULT_SOURCE_ORDER.join();
        })();
  let hasSavedOrder = Boolean(legOrder?.length);
  if (!hasSavedOrder) {
    try {
      hasSavedOrder = Boolean(globalThis.localStorage?.getItem(LEG_ORDER_KEY));
    } catch {
      hasSavedOrder = false;
    }
  }
  const activeMode = current === "manual" ? "manual" : "auto";
  const SPENDING_MODES = PRESETS.filter((p) => p.id === "auto" || p.id === "manual");
  let lastLiveMsg = "";
  let pendingFocus = null;
  const paint = () => {
    const prevSheet = document.getElementById("sheet");
    const prevScroll = prevSheet?.scrollTop || 0;
    const tiers = tierChecklist(off)
      .map((t) => {
        const note = t.last ? `${t.hint} · keep at least one on` : t.hint;
        return `<button type="button" class="opt tierOpt${t.on ? " cur" : ""}" role="checkbox" aria-checked="${t.on}" data-tier="${t.id}"${t.last ? ' aria-disabled="true"' : ""}><span class="lbl">${t.on ? "☑" : "☐"} ${t.label}<span class="sub">${t.on ? note : `${t.hint} · off, Auto skips it`}</span></span></button>`;
      })
      .join("");
    const spendingModes = SPENDING_MODES.map((p) => {
      const cur = p.id === activeMode ? " cur" : "";
      const btn = `<button type="button" class="opt${cur}" data-preset="${p.id}"><span class="lbl">${p.label}<span class="sub">${p.hint}</span></span></button>`;
      if (p.id !== "auto") return btn;
      const tierNote =
        activeMode === "manual"
          ? `<p class="hint" style="margin:2px 0 6px">Applies when Spending is set to Auto.</p>`
          : "";
      return (
        `${btn}` +
        `<div class="tierUnderAuto" style="margin:4px 0 10px 12px;padding-left:10px;border-left:2px solid var(--line,#3c3c3c)${activeMode === "manual" ? ";opacity:.6" : ""}">` +
        `<h4 style="margin:4px 0 6px">Tiers Auto may use</h4>${tierNote}${tiers}</div>`
      );
    }).join("");
    const liveHtml = `<div id="srcOrderLive" role="status" aria-live="polite" aria-atomic="true" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)">${esc(lastLiveMsg)}</div>`;
    const orderHtml =
      `<h4>Source order</h4>${liveHtml}` +
      `${sourceOrderListHtml(order, { models, hasSavedPrefs: hasSavedOrder, legs, autoOrder, includeAutoToggle: true })}` +
      `<h4>First choice per tier</h4>${firstChoicesHtml(order, off, models, { autoOrder })}`;
    openSheet(`<h3>Routing</h3><h4>Spending</h4>${spendingModes}${orderHtml}${closeButtonHtml()}`);
    const sheet = document.getElementById("sheet");
    if (!sheet) return;
    if (prevScroll > 0) sheet.scrollTop = prevScroll;
    if (pendingFocus) {
      const sel = pendingFocus.auto
        ? "#srcOrderAuto"
        : pendingFocus.reset
          ? `[data-src-reset="1"]`
          : `[data-src-move="${pendingFocus.id}"][data-src-dir="${pendingFocus.dir}"]:not([disabled]), [data-src-move="${pendingFocus.id}"]:not([disabled])`;
      sheet.querySelector?.(sel)?.focus?.();
      pendingFocus = null;
    }
    if (sheet._irisChange) sheet.removeEventListener("change", sheet._irisChange);
    const onChange = (ev) => {
      const box = ev.target?.closest?.("[data-src-auto]");
      if (!box) return;
      autoOrder = Boolean(box.checked);
      lastLiveMsg = autoOrder
        ? "Source order set to Auto. Sources are locked."
        : "Source order set to manual. You can reorder connected sources.";
      pendingFocus = { auto: true };
      saveLegOrderAutoLocal(autoOrder);
      onOrderAuto?.(autoOrder);
      sheet.removeEventListener("click", h);
      sheet.removeEventListener("change", onChange);
      paint();
    };
    sheet._irisChange = onChange;
    sheet.addEventListener("change", onChange);
    if (sheet._irisPick) sheet.removeEventListener("click", sheet._irisPick);
    const h = (ev) => {
      if (ev.target.closest("[data-close]")) return;
      if (ev.target.closest("[data-src-auto]")) return;
      const mv = ev.target.closest("[data-src-move]");
      if (mv) {
        if (autoOrder) return;
        const id = mv.getAttribute("data-src-move");
        const delta = Number(mv.getAttribute("data-src-dir"));
        const next = moveVisibleSource(order, id, delta, legs);
        if (next.join() === order.join()) return;
        order = next;
        hasSavedOrder = true;
        const vis = visibleSourceOrder(order, legs);
        const pos = vis.indexOf(id) + 1;
        lastLiveMsg = `Moved ${sourceLabel(id)} to position ${pos} of ${vis.length}.`;
        pendingFocus = { id, dir: delta };
        saveLegOrderLocal(order);
        onOrder?.(order);
        sheet.removeEventListener("click", h);
        sheet.removeEventListener("change", onChange);
        paint();
        return;
      }
      if (ev.target.closest("[data-src-reset]")) {
        if (autoOrder) return;
        order = [...DEFAULT_SOURCE_ORDER];
        hasSavedOrder = true;
        lastLiveMsg = "Source order reset to default.";
        pendingFocus = { reset: true };
        saveLegOrderLocal(order);
        onOrder?.(order);
        sheet.removeEventListener("click", h);
        sheet.removeEventListener("change", onChange);
        paint();
        return;
      }
      const tier = ev.target.closest("[data-tier]");
      if (tier) {
        const next = toggleTier(off, tier.getAttribute("data-tier"));
        if (next.join() === off.join()) return;
        off = next;
        onTiers?.(off);
        sheet.removeEventListener("click", h);
        sheet.removeEventListener("change", onChange);
        paint();
        return;
      }
      const row = ev.target.closest("[data-preset]");
      if (!row) return;
      sheet.removeEventListener("click", h);
      sheet.removeEventListener("change", onChange);
      closeSheet();
      onPick?.(row.getAttribute("data-preset"));
    };
    sheet._irisPick = h;
    sheet.addEventListener("click", h);
    // Pointer drag addition (S90-09): suppress status repaints while dragging, repaint once on drop/end.
    if (sheet._irisDrag) {
      sheet.removeEventListener("dragstart", sheet._irisDrag.start);
      sheet.removeEventListener("dragover", sheet._irisDrag.over);
      sheet.removeEventListener("drop", sheet._irisDrag.drop);
      sheet.removeEventListener("dragend", sheet._irisDrag.end);
    }
    let draggedId = "";
    const onDragStart = (ev) => {
      if (autoOrder) return;
      const row = ev.target?.closest?.("[data-src-row]");
      if (!row) return;
      draggedId = row.getAttribute("data-src-row") || "";
      setSourceOrderDragging(Boolean(draggedId));
    };
    const onDragOver = (ev) => {
      if (!autoOrder && draggedId && ev.target?.closest?.("[data-src-row]")) ev.preventDefault();
    };
    const onDrop = (ev) => {
      const targetRow = ev.target?.closest?.("[data-src-row]");
      const targetId = targetRow?.getAttribute("data-src-row") || "";
      const fromId = draggedId;
      draggedId = "";
      setSourceOrderDragging(false);
      if (autoOrder || !fromId || !targetId || fromId === targetId) return;
      ev.preventDefault();
      const next = reorderVisibleSourceDrop(order, fromId, targetId);
      if (next.join() === order.join()) return;
      order = next;
      saveLegOrderLocal(order);
      onOrder?.(order);
      paint();
    };
    const onDragEnd = () => {
      draggedId = "";
      setSourceOrderDragging(false);
    };
    sheet._irisDrag = { start: onDragStart, over: onDragOver, drop: onDrop, end: onDragEnd };
    sheet.addEventListener("dragstart", onDragStart);
    sheet.addEventListener("dragover", onDragOver);
    sheet.addEventListener("drop", onDrop);
    sheet.addEventListener("dragend", onDragEnd);
    // Touch/pen pointer-drag handler (S90-A2): Android WebView ignores HTML5 dragstart on touch swipes.
    if (sheet._irisTouchDrag) {
      sheet.removeEventListener("pointerdown", sheet._irisTouchDrag.down);
      sheet.removeEventListener("pointermove", sheet._irisTouchDrag.move);
      sheet.removeEventListener("pointerup", sheet._irisTouchDrag.up);
      sheet.removeEventListener("pointercancel", sheet._irisTouchDrag.cancel);
    }
    let touchDrag = null;
    const clearTouchMarks = () => {
      sheet.querySelectorAll?.("[data-src-row]").forEach((el) => {
        el.style.opacity = "";
        el.style.outline = "";
        el.style.borderColor = "";
      });
    };
    const onTouchDown = (ev) => {
      if (autoOrder || (ev.pointerType !== "touch" && ev.pointerType !== "pen")) return;
      if (ev.target?.closest?.("button, input, label, a")) return;
      const row = ev.target?.closest?.("[data-src-row]");
      if (!row) return;
      const id = row.getAttribute("data-src-row") || "";
      if (!id) return;
      touchDrag = { id, startY: ev.clientY, active: false, pointerId: ev.pointerId, row };
      try {
        row.setPointerCapture?.(ev.pointerId);
      } catch {
        /* ignore synthetic events */
      }
    };
    const onTouchMove = (ev) => {
      if (!touchDrag || ev.pointerId !== touchDrag.pointerId) return;
      if (!touchDrag.active && Math.abs(ev.clientY - touchDrag.startY) >= 8) {
        touchDrag.active = true;
        setSourceOrderDragging(true);
        touchDrag.row.style.opacity = "0.72";
        touchDrag.row.style.outline = "2px solid var(--acc,#5cc8ff)";
      }
      if (!touchDrag.active) return;
      ev.preventDefault();
      clearTouchMarks();
      touchDrag.row.style.opacity = "0.72";
      touchDrag.row.style.outline = "2px solid var(--acc,#5cc8ff)";
      const hit = document.elementFromPoint?.(ev.clientX, ev.clientY)?.closest?.("[data-src-row]");
      if (hit && hit.getAttribute("data-src-row") !== touchDrag.id) {
        hit.style.borderColor = "var(--acc,#5cc8ff)";
      }
    };
    const finishTouchDrag = (ev, cancelled) => {
      if (!touchDrag || ev.pointerId !== touchDrag.pointerId) return;
      const st = touchDrag;
      touchDrag = null;
      try {
        st.row.releasePointerCapture?.(st.pointerId);
      } catch {
        /* ignore */
      }
      clearTouchMarks();
      setSourceOrderDragging(false);
      if (cancelled || !st.active || autoOrder) return;
      const hit = document.elementFromPoint?.(ev.clientX, ev.clientY)?.closest?.("[data-src-row]");
      const targetId = hit?.getAttribute("data-src-row") || "";
      if (!targetId || targetId === st.id) return;
      const next = reorderVisibleSourceDrop(order, st.id, targetId);
      if (next.join() === order.join()) return;
      order = next;
      hasSavedOrder = true;
      const vis = visibleSourceOrder(order, legs);
      const pos = vis.indexOf(st.id) + 1;
      lastLiveMsg = `Moved ${sourceLabel(st.id)} to position ${pos} of ${vis.length}.`;
      saveLegOrderLocal(order);
      onOrder?.(order);
      paint();
    };
    const onTouchUp = (ev) => finishTouchDrag(ev, false);
    const onTouchCancel = (ev) => finishTouchDrag(ev, true);
    sheet._irisTouchDrag = {
      down: onTouchDown,
      move: onTouchMove,
      up: onTouchUp,
      cancel: onTouchCancel,
    };
    sheet.addEventListener("pointerdown", onTouchDown);
    sheet.addEventListener("pointermove", onTouchMove, { passive: false });
    sheet.addEventListener("pointerup", onTouchUp);
    sheet.addEventListener("pointercancel", onTouchCancel);
  };
  paint();
}

/**
 * @param models host inventory
 * @param picked highlighted id
 * @param {{ locked: boolean, onPick, onUnlockManual? }} opts
 */
export function showModelSheet(
  models,
  picked,
  { locked = false, activeLeg = "", disabledTiers = [], onPick, onUnlockManual } = {},
) {
  const list = (models || []).length ? models : GROK_MODELS;
  const ranked = locked
    ? sortAlpha(list, (m) => m.label || modelShortLabel(m.id || m))
    : manualModels(list, disabledTiers);
  const rowHtml = (m) => {
    const id = m.id || m;
    const label = m.label || modelShortLabel(id);
    const on = id === picked;
    const parts = [];
    if (typeof m.score === "number") parts.push(`${m.score}% AA`);
    if (m.leg) parts.push(m.leg);
    if (m.level) parts.push(m.level);
    if (m.effort) parts.push(m.effort);
    if (m.heldMinutes) parts.push(`no credits · retry in ${m.heldMinutes} min`);
    else if (m.remainingPct === 0) parts.push("no quota");
    const sub = locked
      ? on
        ? `${parts.join(" · ")} · active`
        : `${parts.join(" · ")} · locked`
      : parts.join(" · ");
    const cls = ["opt", on && "cur", locked && "locked"].filter(Boolean).join(" ");
    return `<button type="button" class="${cls}" data-model="${esc(id)}" data-leg-filter="${esc(m.leg || "")}"${locked ? " disabled" : ""}><span class="lbl">${esc(label)}${sub ? `<span class="sub">${esc(sub)}</span>` : ""}</span></button>`;
  };
  const legTabs = [
    ["all", `All (${ranked.length})`],
    ["antigravity", "Antigravity"],
    ["cursor", "Cursor"],
    ["claude", "Claude"],
  ].map(([k, lbl]) => {
    const cnt = k === "all" ? ranked.length : ranked.filter((m) => m.leg === k).length;
    if (k !== "all" && cnt === 0) return "";
    const saved = localStorage.getItem("iris.modelFilter") || "all";
    const cur = saved === "all" || ranked.some((m) => m.leg === saved) ? k === saved : k === "all";
    return `<button type="button" class="opt${cur ? " primary" : ""}" style="display:inline-flex;width:auto;padding:4px 10px;margin:2px" data-leg-pill="${k}">${lbl}${k === "all" ? "" : ` (${cnt})`}</button>`;
  }).join("");
  const hint = locked
    ? `<p class="hint">A routing tier manages the model. Switch to Manual to unlock every option.</p><button type="button" class="opt primary" data-act="manual"><span class="lbl">Switch to Manual</span></button>`
    : `<p class="hint">Models with tokens left, best benchmark first. Tiers you switched off stay hidden.</p>`;
  const controls = `<div style="margin:6px 0">${legTabs}</div><input id="modelSearchInput" type="search" placeholder="Search Claude, GPT-6.2, DeepSeek, Qwen, Gemini…" style="width:100%;margin:4px 0 8px;padding:7px 10px;border-radius:8px;border:1px solid #3c3c3c;background:#1e1e1e;color:#e5e5e5" />`;
  openSheet(`<h3>Model${locked ? " · Auto" : ""}</h3>${hint}${controls}<div id="modelRowsWrap">${ranked.map(rowHtml).join("")}</div>${closeButtonHtml()}`);
  const sheet = document.getElementById("sheet");
  const savedFilter = localStorage.getItem("iris.modelFilter") || "all";
  let curLeg = savedFilter === "all" || ranked.some((m) => m.leg === savedFilter) ? savedFilter : "all";
  const applyFilter = () => {
    const q = (document.getElementById("modelSearchInput")?.value || "").trim().toLowerCase();
    const wrap = document.getElementById("modelRowsWrap");
    if (!wrap) return;
    const filtered = ranked.filter((m) => {
      if (curLeg !== "all" && m.leg !== curLeg) return false;
      if (!q) return true;
      return `${m.id} ${m.label || ""} ${m.leg || ""}`.toLowerCase().includes(q);
    });
    wrap.innerHTML =
      filtered.map(rowHtml).join("") ||
      "<p class='hint'>No models with tokens in the tiers you left on.</p>";
  };
  applyFilter();
  document.getElementById("modelSearchInput")?.addEventListener("input", applyFilter);
  sheet?.querySelectorAll("[data-leg-pill]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      curLeg = btn.getAttribute("data-leg-pill") || "all";
      localStorage.setItem("iris.modelFilter", curLeg);
      sheet.querySelectorAll("[data-leg-pill]").forEach((b) => b.classList.toggle("primary", b === btn));
      applyFilter();
    });
  });
  bindSheet("data-model", onPick, {
    onAct: (act, done) => {
      if (act === "manual") {
        done?.();
        closeSheet();
        onUnlockManual?.();
      }
    },
  });
}

function leftColor(n) {
  if (n >= 40) return { stroke: "#7CFF6B", cls: "uOk" };
  if (n >= 15) return { stroke: "#FFE14A", cls: "uHot" };
  return { stroke: "#FF5A1F", cls: "uCrit" };
}

function oneRing(n) {
  const c = 2 * Math.PI * 12;
  const col = leftColor(n ?? 0).stroke;
  const off = n == null ? c : c * (1 - n / 100);
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12" fill="none" stroke="#830094" stroke-width="7"/>${
    n != null && n > 0
      ? `<circle cx="16" cy="16" r="12" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="butt" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 16 16)"/>`
      : ""
  }</svg>`;
}

function quotaRingSvg(n5, n7, h5Disabled) {
  if (n5 == null || h5Disabled) return oneRing(n7);
  const c5 = 2 * Math.PI * 11;
  const c7 = 2 * Math.PI * 5.2;
  const o5 = c5 * (1 - n5 / 100);
  const o7 = n7 == null ? 0 : c7 * (1 - n7 / 100);
  const col5 = leftColor(n5).stroke;
  const col7 = leftColor(n7 ?? 0).stroke;
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="none" stroke="#830094" stroke-width="6"/>${
    n5 > 0
      ? `<circle cx="16" cy="16" r="11" fill="none" stroke="${col5}" stroke-width="6" stroke-linecap="butt" stroke-dasharray="${c5.toFixed(1)}" stroke-dashoffset="${o5.toFixed(1)}" transform="rotate(-90 16 16)"/>`
      : ""
  }<circle cx="16" cy="16" r="5.2" fill="none" stroke="#830094" stroke-width="3.2"/>${
    n7 != null && n7 > 0
      ? `<circle cx="16" cy="16" r="5.2" fill="none" stroke="${col7}" stroke-width="3.2" stroke-linecap="butt" stroke-dasharray="${c7.toFixed(1)}" stroke-dashoffset="${o7.toFixed(1)}" transform="rotate(-90 16 16)"/>`
      : ""
  }</svg>`;
}

function appMark(key) {
  const k = String(key || "");
  const body =
    k === "cursor"
      ? `<path d="M6 5l13 5-5.2 1.2L11 17z" fill="currentColor"/>`
      : k === "claude"
        ? `<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>`
        : (k === "antigravity" || k === "antigravity-cli")
          ? `<circle cx="12" cy="12" r="2" fill="currentColor"/><ellipse cx="12" cy="12" rx="8" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(28 12 12)"/><ellipse cx="12" cy="12" rx="8" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-28 12 12)"/>`
          : k === "actions"
            ? `<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 8.5v7l6-3.5z" fill="currentColor"/>`
            : `<path d="M12 4c3 3.2 5 5.4 5 8.2a5 5 0 0 1-10 0C7 9.4 9 7.2 12 4z" fill="currentColor"/>`;
  return `<span class="uMark" aria-hidden="true"><svg viewBox="0 0 24 24">${body}</svg></span>`;
}

export function renderUsageBar(
  el,
  usage,
  { onOpen, paired = false, statusError = "", sourceOrder = DEFAULT_SOURCE_ORDER } = {},
) {
  if (!el) return;
  const products = Array.isArray(usage?.products) ? usage.products : [];
  const groups = [];
  for (const p of products) {
    if (!p || p.hidden) continue;
    // Antigravity: a dial for each model family (Gemini, Claude). Its other figures stay in the sheet only.
    const ag = p.program === "antigravity" || p.program === "antigravity-cli";
    const single = p.id === "agy-cli";
    const dial = ag && !single ? agDialLabel(p) : null;
    if (ag && !single && !dial) continue;
    const key = dial ? p.id : p.program || p.id;
    let g = groups.find((row) => row.key === key);
    if (!g) {
      g = { key, mark: p.program || key, label: dial || p.label || key, items: [] };
      groups.push(g);
    }
    g.items.push(p);
  }
  if (!groups.length) {
    if (!paired && !statusError) {
      el.hidden = true;
      el.replaceChildren();
      return;
    }
    el.hidden = false;
    lastBar = { el, usage, onOpen, paired, statusError, sourceOrder };
    const sub = statusError ? "Tap to retry" : "Syncing…";
    const tip = statusError ? `Usage meters unavailable (${statusError}). Tap to retry.` : "Syncing usage meters from host…";
    el.innerHTML = `<button type="button" class="uChip uFallback" data-usage-chip="sync" title="${esc(tip)}" aria-label="${esc(tip)}">${quotaRingSvg(null, null, true)}<span class="uMeta"><span class="uName">Usage</span><span class="uNums"><span class="uSep">${esc(sub)}</span></span></span></button>`;
    el.onclick = (ev) => {
      if (ev.target.closest("[data-usage-chip]")) onOpen?.(usage, "sync");
    };
    return;
  }
  el.hidden = false;
  lastBar = { el, usage, onOpen, paired, statusError, sourceOrder };
  const repOf = (g) => g.items.slice().sort((a, b) => (a.d7Left ?? 101) - (b.d7Left ?? 101))[0];
  const ordered = sortPrograms(groups, loadProgramSort(), {
    label: (g) => g.label,
    left: (g) => remainingPct(repOf(g)),
    sourceOrder,
  });
  el.innerHTML = ordered
    .map((g) => {
      const p = repOf(g);
      const has5 = p.h5Left != null && Number.isFinite(Number(p.h5Left));
      const h5Dis = Boolean(p.h5Disabled);
      const n5 = has5 ? Math.max(0, Math.min(100, Math.round(p.h5Left))) : null;
      const n7 = p.d7Left == null ? null : Math.max(0, Math.min(100, Math.round(p.d7Left)));
      const usd =
        p.remainingUsd != null && Number.isFinite(Number(p.remainingUsd))
          ? Number(p.remainingUsd)
          : null;
      const c5 = has5 && !h5Dis ? leftColor(n5) : null;
      const c7 = leftColor(n7 ?? 0);
      // A kept reading shows its age instead of the numbers. The ring still shows the last values.
      const kept = Boolean(p.stale && p.asOf != null);
      const title = kept
        ? staleTooltip(p)
        : usd != null
          ? `${p.name || p.label}: $${usd.toFixed(2)} remaining`
        : has5
        ? h5Dis
          ? `${p.name || p.label}: 5h paused, period ${n7}% left`
          : `${p.name || p.label}: 5h ${n5}% · period ${n7}% left`
        : n7 == null
          ? `${p.name || p.label}: no meter`
          : `${p.name || p.label}: ${n7}% left`;
      const tip = [title, ...agDialIndicators(p)].join("\n");
      const nums = kept
        ? esc(staleLabel(p.asOf, Date.now()))
        : usd != null
          ? `<span class="${c7.cls}">$${usd.toFixed(2)}</span>`
        : n7 == null
        ? `<span class="uSep">—</span>`
        : has5
        ? h5Dis
          ? `<span class="uSep">—</span><span class="uSep">/</span><span class="${c7.cls}">${n7}</span>`
          : `<span class="${c5.cls}">${n5}</span><span class="uSep">/</span><span class="${c7.cls}">${n7}</span>`
        : `<span class="${c7.cls}">${n7}%</span>`;
      return `<button type="button" class="uChip${p.stale ? " uStale ringStale" : ""}" data-usage-chip="${esc(g.key)}" title="${esc(tip)}" aria-label="${esc(tip)}">${appMark(g.mark)}${quotaRingSvg(n5, n7, h5Dis)}<span class="uMeta"><span class="uName">${esc(g.label)}</span><span class="uNums">${nums}</span></span></button>`;
    })
    .join("");
  el.onclick = (ev) => {
    const id = ev.target.closest("[data-usage-chip]")?.getAttribute("data-usage-chip");
    onOpen?.(usage, id);
  };
}

/** Last usage bar and usage data, so a sort change can repaint both without a host round trip. */
let lastBar = null;
let lastUsageForSort = null;

function onProgramSortClick(ev) {
  const btn = ev.target.closest?.("[data-program-sort]");
  if (!btn) return;
  saveProgramSort(btn.getAttribute("data-program-sort"));
  if (lastBar) {
    renderUsageBar(lastBar.el, lastBar.usage, {
      onOpen: lastBar.onOpen,
      paired: lastBar.paired,
      statusError: lastBar.statusError,
      sourceOrder: lastBar.sourceOrder,
    });
  }
  if (lastUsageForSort) showUsageSheet(lastUsageForSort, lastUsageOpts);
}

let lastUsageOpts = {};

export function showUsageSheet(usage, opts = {}) {
  const products = usage?.products || [];
  // The usage sheet fills the window on every screen, like every other popup.
  lastUsageForSort = usage;
  lastUsageOpts = opts;
  if (!products.length) {
    const msg = opts.statusError
      ? `Could not read usage meters (${esc(opts.statusError)}).`
      : "Syncing usage meters from the host…";
    openSheet(
      `<h3>Usage meters</h3><p class="hint">${msg}</p><div class="row" style="margin-top:12px"><button type="button" class="primary" data-usage-refresh>Refresh usage</button></div>${closeButtonHtml()}`,
    );
    const sheet = document.getElementById("sheet");
    sheet?.classList.add("full");
    sheet?.querySelector("[data-usage-refresh]")?.addEventListener("click", () => opts.onRefresh?.());
    return;
  }
  const mode = loadProgramSort();
  const sortRow = `<div class="sortRow" role="group" aria-label="Sort programs">${PROGRAM_SORT_OPTIONS.map(
    ([id, label]) =>
      `<button type="button" class="sortBtn${id === mode ? " on" : ""}" data-program-sort="${id}" aria-pressed="${id === mode}">${label}</button>`,
  ).join("")}<button type="button" class="sortBtn" data-usage-leaderboard>Leaderboard</button></div>`;
  const cards = sortPrograms(
    products.filter((p) => !p.hidden),
    mode,
    { sourceOrder: opts.sourceOrder ?? lastBar?.sourceOrder ?? DEFAULT_SOURCE_ORDER },
  )
    .map((p) => {
      const has5 = p.h5Left != null && Number.isFinite(Number(p.h5Left));
      const h5Dis = Boolean(p.h5Disabled);
      const n5 = has5 ? Math.max(0, Math.min(100, Math.round(p.h5Left))) : null;
      const n7 = p.d7Left == null ? null : Math.max(0, Math.min(100, Math.round(p.d7Left)));
      const usd =
        p.remainingUsd != null && Number.isFinite(Number(p.remainingUsd))
          ? Number(p.remainingUsd)
          : null;
      const c5 = has5 && !h5Dis ? leftColor(n5) : null;
      const c7 = leftColor(n7 ?? 0);
      const row7 =
        usd != null
          ? `<div class="uBarRow"><span class="uBarWin">$</span><div class="uBarTrack"><div class="uBarFill" style="width:${n7 ?? 0}%;background:${c7.stroke}"></div></div><span class="uBarPct ${c7.cls}">$${usd.toFixed(2)} left</span><span class="uBarRst">↻ ${esc(p.reset7d || "prepaid")}</span></div>`
        : n7 == null
        ? `<div class="uBarRow"><span class="uBarWin">plan</span><div class="uBarTrack"></div><span class="uBarPct">No meter</span></div>`
        : `<div class="uBarRow"><span class="uBarWin">${p.id === "actions" ? "min" : "7d"}</span><div class="uBarTrack"><div class="uBarFill" style="width:${n7}%;background:${c7.stroke}"></div></div><span class="uBarPct ${c7.cls}">${n7}% left</span><span class="uBarRst">↻ ${esc(p.reset7d || "period")}</span></div>`;
      const row5 = has5
        ? h5Dis
          ? `<div class="uBarRow" style="opacity:0.55"><span class="uBarWin">5h</span><div class="uBarTrack"><div class="uBarFill" style="width:0%;background:#6e6e73"></div></div><span class="uBarPct">Paused</span><span class="uBarRst">Weekly</span></div>`
          : `<div class="uBarRow"><span class="uBarWin">5h</span><div class="uBarTrack"><div class="uBarFill" style="width:${n5}%;background:${c5.stroke}"></div></div><span class="uBarPct ${c5.cls}">${n5}% left</span><span class="uBarRst">↻ ${esc(p.reset5h || "5h")}</span></div>`
        : "";
      return `<div class="uSheetCard"><div class="uSheetHead">${quotaRingSvg(n5, n7, h5Dis)}<div><div class="uSheetTitle">${esc(p.name || p.label)}</div><div class="uSheetSub">${esc(p.models || "Cursor")}</div></div></div>${row7}${row5}</div>`;
    })
    .join("");
  openSheet(`${sortRow}${cards}${closeButtonHtml()}`);
  const sheet = document.getElementById("sheet");
  sheet?.removeEventListener("click", onProgramSortClick);
  sheet?.addEventListener("click", onProgramSortClick);
  sheet?.querySelector("[data-usage-leaderboard]")?.addEventListener("click", () => opts.onLeaderboard?.());
  sheet?.classList.add("full");
}
