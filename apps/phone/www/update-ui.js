/**
 * The update prompt (Install | Later), the one-time donate note after an update (No Thanks | Donate),
 * and Settings → About. Donate never sits on the update prompt.
 */
import { closeSheet, openSheet, setStatusMsg } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { APP_VERSION, RELEASES_URL, UI_VERSION, VENMO_URL } from "./app-version.js";
import { donateNote } from "./update-model.js";
import { KEYS, createUpdateChecker, installUpdate, openExternal } from "./update-check.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The About row's value in Settings. */
export const aboutLabel = () => `v${APP_VERSION} · UI ${UI_VERSION}`;

/** Status line text for each install result. */
export const INSTALL_STATUS = {
  started: "Installing the update. Iris reopens when it is done.",
  permission: "Allow Iris to install apps, then tap Install again.",
  opened: "Opened the download in your browser.",
  failed: "The update could not be downloaded. Try again later.",
};

const sheetBusy = (doc = globalThis.document) => doc?.getElementById("sheet")?.classList.contains("open") === true;

/** Runs show() once no other sheet is open, so a launch prompt never covers what the person is doing. */
function whenSheetFree(show, tries = 300) {
  if (!sheetBusy()) return show();
  if (tries > 0) setTimeout(() => whenSheetFree(show, tries - 1), 2000);
}

function bindButtons(handlers) {
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-upd],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    handlers[t.dataset.upd]?.();
  };
}

export function updatePromptHtml(update) {
  const action = update.asset ? "Install" : "View release";
  const body = update.asset
    ? "Install downloads it and updates Iris in place. Your settings, pairing and chats are kept."
    : "There is no installer for this device in the release yet. View release opens it in your browser.";
  return (
    `<h3 id="updTitle">Iris ${esc(update.version)} is available</h3>` +
    `<p class="hint">You have ${esc(APP_VERSION)}. ${esc(body)}</p>` +
    `<button type="button" class="opt" data-upd="notes"><span class="lbl">What's new</span></button>` +
    `<button type="button" class="opt" data-upd="install"><span class="lbl">${action}</span></button>` +
    `<button type="button" class="opt" data-upd="later"><span class="lbl">Later</span></button>`
  );
}

export function showUpdatePrompt(update, checker) {
  openSheet(updatePromptHtml(update));
  bindButtons({
    notes: () => void openExternal(update.page),
    install: async () => {
      closeSheet();
      if (update.asset) setStatusMsg(`Downloading Iris ${update.version}…`);
      const result = await installUpdate(update);
      setStatusMsg(INSTALL_STATUS[result], result === "failed");
    },
    later: () => {
      checker.snooze(update);
      closeSheet();
    },
  });
}

export function donateNoteHtml() {
  return (
    `<h3>Thanks for updating Iris</h3>` +
    `<p class="hint">Iris is free and built in spare time. If it helps you, a donation supports development. This note shows once per update.</p>` +
    `<button type="button" class="opt" data-upd="nothanks"><span class="lbl">No Thanks</span></button>` +
    `<button type="button" class="opt" data-upd="donate"><span class="lbl">Donate</span></button>`
  );
}

export function showDonateNote() {
  openSheet(donateNoteHtml());
  bindButtons({
    nothanks: () => closeSheet(),
    donate: () => {
      closeSheet();
      void openExternal(VENMO_URL);
    },
  });
}

export function aboutHtml() {
  const line = (k, v) => `<div class="setLine"><b>${esc(k)}</b> ${esc(v)}</div>`;
  return (
    `<h3>About</h3>` +
    `<div class="setGuide">${line("Version", APP_VERSION)}${line("UI", String(UI_VERSION))}</div>` +
    `<button type="button" class="opt setRow" data-upd="changelog"><span class="lbl">Changelog</span><span class="val">GitHub releases</span></button>` +
    `<button type="button" class="opt setRow" data-upd="check"><span class="lbl">Check for updates</span></button>` +
    `<button type="button" class="opt setRow" data-upd="donate"><span class="lbl">Donate</span><span class="val">Venmo</span></button>` +
    closeButtonHtml()
  );
}

export function showAboutSheet(checker) {
  openSheet(aboutHtml());
  bindButtons({
    changelog: () => void openExternal(RELEASES_URL),
    donate: () => void openExternal(VENMO_URL),
    check: async () => {
      setStatusMsg("Checking for updates…");
      const update = await checker.check({ manual: true });
      if (update) showUpdatePrompt(update, checker);
      else setStatusMsg(`Iris ${APP_VERSION} is up to date, or GitHub could not be reached.`);
    },
  });
}

/**
 * Wires the updater at launch: the one-time donate note when this build is newer than the last one that ran,
 * then the GitHub check now and every 24 hours. Returns the checker for Settings → About.
 */
export function startUpdates(storage = globalThis.localStorage) {
  const checker = createUpdateChecker({ onUpdate: (update) => whenSheetFree(() => showUpdatePrompt(update, checker)) });
  const note = donateNote({
    current: APP_VERSION,
    seen: storage?.getItem(KEYS.seen) ?? null,
    installing: storage?.getItem(KEYS.installing) ?? null,
    paired: Boolean(storage?.getItem("iris.deviceToken")),
  });
  if (note.record) {
    storage?.setItem(KEYS.seen, note.record);
    storage?.removeItem(KEYS.installing);
  }
  if (note.show) setTimeout(() => whenSheetFree(showDonateNote), 1500);
  checker.start();
  return checker;
}
