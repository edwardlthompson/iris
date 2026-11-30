/**
 * Onboarding for the Android app: notifications and background permissions.
 * Shown once after the first pairing, and any time from Settings.
 */
import { closeSheet, openSheet } from "./shell.js";
import {
  isNativeApp,
  nativePermissions,
  nativeStatus,
  openNativeSettings,
  openNativeUrl,
  requestNativeNotifications,
  requestNativeUnrestricted,
} from "./native-link.js";
import { notificationHint, onboardingState, remoteAccess } from "./onboarding-state.js";
import { cliBlockHtml, escapeHtml, summaryText } from "./cli-setup-model.js";
import { confirmLines, missingTools, progressLabel, resultSummary } from "./cli-install-model.js";

const TAILSCALE_ANDROID = "https://play.google.com/store/apps/details?id=com.tailscale.ipn";
const TAILSCALE_DESKTOP = "https://tailscale.com/download";

const DONE_KEY = "iris.onboarded";
/** Which command-line tools the person has ticked as signed in. Per phone, never sent anywhere. */
const SIGNED_KEY = "iris.cliSignedIn";
/** The computer's latest answer to a tool check, and when the sheet last asked for one. */
let cliSend = null;
let cliLatest = null;
let cliAskedAt = 0;
/** The notifications Allow was tapped at least once in this sheet, so a refusal can say where to fix it. */
let notifyTried = false;

export function onboardingDone() {
  try {
    return localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return true;
  }
}

function markDone() {
  try {
    localStorage.setItem(DONE_KEY, "1");
  } catch {
    /* storage unavailable: the sheet may show once more */
  }
}

/** The onboarding sheet is the one on screen right now. Checked against the DOM, not a flag, so a sheet closed any other way stays closed. */
function onboardingOnScreen() {
  const sheet = document.getElementById("sheet");
  return Boolean(sheet?.classList.contains("open") && sheet.querySelector('[data-ob="done"]'));
}

function row(title, hint, granted, action) {
  const control = granted
    ? `<span class="obOk">Allowed</span>`
    : `<button type="button" class="obBtn" data-ob="${action}">Allow</button>`;
  return `<div class="obRow"><div class="obText"><div class="obTitle">${title}</div><div class="obHint">${hint}</div></div>${control}</div>`;
}

/** Remote access: the status line, and, until Tailscale is in use, the steps with links. */
function remoteBlock(url) {
  const remote = remoteAccess(url);
  let html =
    `<div class="obRow"><div class="obText"><div class="obTitle">Reach your computer away from home</div>` +
    `<div class="obHint">${remote.text}</div></div>${remote.on ? `<span class="obOk">On</span>` : ""}</div>`;
  if (!remote.on) {
    html +=
      `<p class="hint">Takes about two minutes. Tailscale is free for personal use.</p>` +
      `<ol class="hint"><li>Install Tailscale on this phone and on your computer.</li>` +
      `<li>Sign in with the same account on both.</li>` +
      `<li>Leave Tailscale switched on. Iris reconnects by itself.</li></ol>` +
      `<button type="button" class="opt" data-ob="tsPhone"><span class="lbl">Get Tailscale for this phone<span class="hint">Opens the Play Store.</span></span></button>` +
      `<button type="button" class="opt" data-ob="tsComputer"><span class="lbl">Get Tailscale for your computer<span class="hint">Opens tailscale.com/download.</span></span></button>`;
  }
  return html;
}

/** The address the sheet was last painted with. */
let shownUrl = null;
let statusTimer = null;

function paint(perms, url = "") {
  shownUrl = url;
  openSheet(
    `<h3>Set up Iris</h3>` +
      `<p class="hint">Iris tells you when a turn finishes, even with the app in the background. Two permissions make that reliable.</p>` +
      row(
        "Notifications",
        notificationHint(perms, { tried: notifyTried }),
        perms.notifications,
        "notifications",
      ) +
      row(
        "Stay connected",
        "Lets Android keep Iris connected in the background (battery optimization off).",
        perms.unrestricted,
        "unrestricted",
      ) +
      remoteBlock(url) +
      cliSection() +
      `<button type="button" class="opt" data-ob="settings"><span class="lbl">Open app settings<span class="hint">If your phone has its own battery manager, set Iris to Unrestricted there.</span></span></button>` +
      `<button type="button" class="opt" data-ob="done">Done</button>`,
  );
  const sheet = document.getElementById("sheet");
  sheet?.removeEventListener("click", onOnboardingClick);
  sheet?.addEventListener("click", onOnboardingClick);
  sheet?.removeEventListener("change", onCliChange);
  sheet?.addEventListener("change", onCliChange);
}

async function current() {
  const [perms, status] = await Promise.all([nativePermissions(), nativeStatus()]);
  return { perms, url: status?.url || "" };
}

async function refresh() {
  if (!onboardingOnScreen()) return;
  const { perms, url } = await current();
  paint(perms, url);
}

async function onOnboardingClick(ev) {
  const btn = ev.target.closest?.("[data-ob]");
  if (!btn) return;
  const action = btn.getAttribute("data-ob");
  if (action === "notifications") {
    notifyTried = true;
    await requestNativeNotifications();
    await refresh();
  } else if (action === "unrestricted") {
    await requestNativeUnrestricted();
    // Android shows its own dialog; the sheet refreshes when the app is back in view.
  } else if (action === "settings") {
    await openNativeSettings();
  } else if (action === "tsPhone") {
    await openNativeUrl(TAILSCALE_ANDROID);
  } else if (action === "tsComputer") {
    await openNativeUrl(TAILSCALE_DESKTOP);
  } else if (action === "cliRecheck") {
    requestCli();
    renderCli();
  } else if (action === "cliInstallAsk" || action === "cliInstallCancel" || action === "cliInstallGo" || action === "cliSignIn") {
    handleCliAction(action, btn);
  } else if (action === "cliCopy") {
    await copyCommand(btn);
  } else if (action === "done") {
    markDone();
    notifyTried = false;
    closeSheet();
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refresh();
});

/**
 * While the sheet is open, watch the connection: repaint only when the address changes, so the
 * status line goes from "Checking" to the real route without interrupting a tap.
 */
function watchStatus() {
  if (statusTimer) return;
  statusTimer = setInterval(async () => {
    if (!onboardingOnScreen()) {
      clearInterval(statusTimer);
      statusTimer = null;
      return;
    }
    const { perms, url } = await current();
    if (url !== shownUrl) paint(perms, url);
  }, 3000);
}

/**
 * Opens the sheet when something is still missing (or it was never finished).
 * Returns false and marks onboarding done when everything is already allowed.
 */
export async function openOnboarding({ force = false } = {}) {
  if (!isNativeApp()) return false;
  const { perms, url } = await current();
  const state = onboardingState(perms, { done: onboardingDone(), force });
  if (state.markDone) markDone();
  if (!state.show) return false;
  if (force) notifyTried = false;
  paint(perms, url);
  watchStatus();
  requestCli();
  return true;
}

/* ---- Command-line tools: a live check on the computer, and the sign-in ticks on this phone ---- */

/** Set by the app when it connects. It sends one message to the computer over the open connection. */
export function setCliSender(send) {
  cliSend = send;
}

/** The computer's answer to a check. Repaints the list if the sheet is open. */
export function receiveCliStatus(msg) {
  cliLatest = msg;
  cliAskedAt = 0;
  renderCli();
}

function signedInMap() {
  try {
    const map = JSON.parse(localStorage.getItem(SIGNED_KEY) || "{}");
    return map && typeof map === "object" ? map : {};
  } catch {
    return {};
  }
}

function setSignedIn(id, on) {
  const map = signedInMap();
  map[id] = Boolean(on);
  try {
    localStorage.setItem(SIGNED_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable: the ticks last until the app closes */
  }
}

/** The checklist section of the sheet. The rows fill in when the computer answers. */
function cliSection() {
  return (
    `<div class="obRow"><div class="obText"><div class="obTitle">Command-line tools</div>` +
    `<div class="obHint">Run these commands on your computer, not on this phone. Iris checks each tool live.</div></div>` +
    `<button type="button" class="obBtn cliBtn" data-ob="cliRecheck">Check again</button></div>` +
    `<div id="cliArea">${cliAreaHtml()}</div>`
  );
}

/** Before the first answer the list says so. If the answer is slow, it says the computer did not reply. */
function cliInner() {
  if (!cliLatest && cliAskedAt && Date.now() - cliAskedAt > 8000) {
    return `<p class="hint" id="cliSummary">No answer from your computer yet. Check the connection above.</p>`;
  }
  return cliBlockHtml(cliLatest, signedInMap());
}

/** Repaints the list, keeping any tool the person has open. */
function renderCli() {
  const block = document.getElementById("cliArea");
  if (!block) return;
  const open = new Set([...block.querySelectorAll("details[open]")].map((d) => d.dataset.cli));
  block.innerHTML = cliAreaHtml();
  block.querySelectorAll("details[data-cli]").forEach((d) => {
    if (open.has(d.dataset.cli)) d.open = true;
  });
}

function setCliSummary(text) {
  const summary = document.getElementById("cliSummary");
  if (summary) summary.textContent = text;
}

function requestCli() {
  if (!cliSend) {
    setCliSummary("Not connected to your computer yet.");
    return;
  }
  cliAskedAt = Date.now();
  setCliSummary("Checking…");
  cliSend({ type: "cli_status" });
}

/** A sign-in tick. Only the summary changes, so the checkbox keeps its focus. */
function onCliChange(ev) {
  const box = ev.target;
  const id = box?.getAttribute?.("data-cli-signed");
  if (!id) return;
  setSignedIn(id, box.checked);
  setCliSummary(summaryText(cliLatest, signedInMap()));
}

/* ---- Install all: a confirmation, the steps running on the computer, and a sign-in for each tool ---- */

let cliConfirmOpen = false;
let cliConfirmIds = null;
let cliBusy = false;
let cliSummaryText = "";
const cliSteps = new Map();
const KIND_LABEL = { install: "Install", "sign-in": "Sign in", "self-check": "Check" };

function cliToolName(id) {
  return cliLatest?.catalog?.find((e) => e.id === id)?.name ?? id;
}

function cliAllIds() {
  return Array.isArray(cliLatest?.catalog) ? cliLatest.catalog.map((e) => e.id) : [];
}

/** The install or check button, and the confirmation that lists every command before anything runs. */
function cliInstallBar() {
  const missing = missingTools(cliLatest);
  const label = missing.length ? "Install all" : "Sign in and check all";
  let html = `<div class="cliBar"><button type="button" class="obBtn cliBtn cliWide" data-ob="cliInstallAsk"${
    cliBusy ? " disabled" : ""
  }>${label}</button></div>`;
  if (cliConfirmOpen) {
    const ids = cliConfirmIds ?? (missing.length ? missing.map((t) => t.id) : cliAllIds());
    html +=
      `<div class="cliConfirm"><p class="hint">Iris will run these official install commands on this computer. Each command is shown here first.</p>` +
      confirmLines(cliLatest, ids)
        .map((line) => `<p class="cliLineItem"><code>${escapeHtml(line)}</code></p>`)
        .join("") +
      `<p class="hint">Sign-in windows open on this computer for the tools that need them. You finish sign-in there.</p>` +
      `<div class="cliBar"><button type="button" class="obBtn cliBtn cliWide" data-ob="cliInstallGo">Install now</button>` +
      `<button type="button" class="opt cliWide" data-ob="cliInstallCancel">Cancel</button></div></div>`;
  }
  return html;
}

/** Each step as it runs on the computer, then the result for the whole run. */
function cliProgressHtml() {
  let html = "";
  for (const [key, step] of cliSteps) {
    const [tool, kind] = key.split(":");
    html +=
      `<p class="hint cliStep"><span class="cliStepName">${escapeHtml(cliToolName(tool))} · ${escapeHtml(
        KIND_LABEL[kind] ?? kind,
      )}</span> <span class="cliStepState" data-state="${escapeHtml(step.state)}">${escapeHtml(
        progressLabel(step.state),
      )}</span><br>${escapeHtml(step.message)}</p>`;
  }
  if (cliSummaryText) html += `<p class="hint cliStep">${escapeHtml(cliSummaryText)}</p>`;
  return html;
}

function cliAreaHtml() {
  return `${cliInstallBar()}<div id="cliBlock">${cliInner()}</div>${cliProgressHtml()}`;
}

/** The computer reports each step as it runs. */
export function receiveCliProgress(ev) {
  cliBusy = true;
  cliSteps.set(`${ev.tool}:${ev.kind}`, { state: ev.state, message: ev.message });
  renderCli();
}

/** The computer reports the end of the run. The checklist is refreshed by a status message after it. */
export function receiveCliInstallResult(msg) {
  cliBusy = false;
  cliSummaryText = msg.error ? `The run stopped: ${msg.error}` : resultSummary(msg.results ?? []);
  renderCli();
}

function handleCliAction(action, btn) {
  if (action === "cliInstallAsk") {
    cliConfirmIds = null;
    cliConfirmOpen = true;
  } else if (action === "cliInstallCancel") {
    cliConfirmOpen = false;
  } else if (action === "cliInstallGo") {
    const missing = missingTools(cliLatest).map((t) => t.id);
    const ids = cliConfirmIds ?? (missing.length ? missing : cliAllIds());
    cliConfirmOpen = false;
    cliConfirmIds = null;
    cliBusy = true;
    cliSummaryText = "";
    cliSteps.clear();
    cliSend?.({ type: "cli_install", confirmed: true, tools: ids });
  } else if (action === "cliSignIn") {
    const tool = btn.getAttribute("data-tool") || "";
    const status = cliLatest?.tools?.find((t) => t.id === tool);
    if (!status?.installed) {
      // Installing asks first, the same as "Install all".
      cliConfirmIds = [tool];
      cliConfirmOpen = true;
    } else {
      cliBusy = true;
      cliSummaryText = "";
      cliSteps.clear();
      cliSend?.({ type: "cli_signin", tool, confirmed: true });
    }
  }
  renderCli();
}

/** Copies a command. If the phone refuses, the command is selected so the person can copy it. */
async function copyCommand(btn) {
  const text = btn.getAttribute("data-cmd") || "";
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    ok = false;
  }
  if (!ok) {
    const code = btn.parentElement?.querySelector("code");
    if (code) {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }
  btn.textContent = ok ? "Copied" : "Selected";
  setTimeout(() => {
    btn.textContent = "Copy";
  }, 1600);
}
