import { closeButtonHtml } from "./close-button.js";
/**
 * Desktop Permissions sheet: notification state, keep awake and sounds.
 * The rules are pure and tested. boot.js only wires the settings row to showDesktopPermissions.
 * openSheet and closeSheet are passed in, so this module loads without shell.js, which needs the page.
 */

export const KEEP_AWAKE_KEY = "iris.keepAwake";
export const SOUNDS_KEY = "iris.sounds";
/** The Windows page where a blocked app gets its notifications back (UX-001). */
export const WINDOWS_NOTIFICATION_SETTINGS = "ms-settings:notifications";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// A flag is on unless it was turned off. Storage that throws (private mode, blocked site data) reads as on.
function readFlag(key, storage) {
  try {
    return storage.getItem(key) !== "off";
  } catch {
    return true;
  }
}

function writeFlag(key, on, storage) {
  try {
    storage.setItem(key, on ? "on" : "off");
  } catch {
    /* private mode: the choice lasts only for this session */
  }
}

export const keepAwakeOn = (storage = globalThis.localStorage) => readFlag(KEEP_AWAKE_KEY, storage);
export const setKeepAwake = (on, storage = globalThis.localStorage) => writeFlag(KEEP_AWAKE_KEY, on, storage);
export const soundsOn = (storage = globalThis.localStorage) => readFlag(SOUNDS_KEY, storage);
export const setSounds = (on, storage = globalThis.localStorage) => writeFlag(SOUNDS_KEY, on, storage);

/** What the notification permission means in words, and whether its row can be tapped. */
export function notificationState(permission) {
  if (permission === "granted") return { act: null, hint: "Allowed" };
  if (permission === "denied") return { act: "unblock", hint: "Blocked. Tap to open Windows settings" };
  if (permission === "default") return { act: "allow", hint: "Not asked yet. Tap to allow" };
  return { act: null, hint: "Not available in this window" };
}

/** The three controls in sheet order. Each row carries its tap action (act) and whether it shows a tick (on). */
export function permissionRows({ permission, keepAwake, sounds }) {
  const notes = notificationState(permission);
  return [
    { act: notes.act, label: "Notifications", hint: notes.hint, on: permission === "granted" },
    { act: "awake", label: "Keep awake", hint: "Screen stays on while Iris is open", on: keepAwake },
    { act: "sounds", label: "Sounds", hint: "Chime when a turn finishes", on: sounds },
  ];
}

/** The sheet's HTML. Rows use the settings layout (.setRow). A row without an act is not tappable. */
export function permissionsSheetHtml(rows) {
  const body = rows
    .map((r) => {
      const inner = `<span class="lbl">${esc(r.label)}${r.on ? " ✓" : ""}</span><span class="hint">${esc(r.hint)}</span>`;
      return r.act
        ? `<button type="button" class="opt setRow" data-act="${r.act}">${inner}</button>`
        : `<div class="opt setRow">${inner}</div>`;
    })
    .join("");
  return `<h3>Permissions</h3>${body}${closeButtonHtml()}`;
}

/** Notification options with the Sounds setting applied. `silent` drops the chime where the platform honours it. */
export function notificationOptions(base, storage = globalThis.localStorage) {
  return { ...base, silent: !soundsOn(storage) };
}

/**
 * Opens the sheet and handles its taps. Each change repaints the sheet in place, so the one history
 * entry that openSheet made stays the only one.
 */
export function showDesktopPermissions({
  openSheet,
  closeSheet,
  onKeepAwake = () => {},
  onUnblock = () => globalThis.open?.(WINDOWS_NOTIFICATION_SETTINGS),
  storage = globalThis.localStorage,
}) {
  const rows = () =>
    permissionRows({
      permission: globalThis.Notification?.permission,
      keepAwake: keepAwakeOn(storage),
      sounds: soundsOn(storage),
    });
  const sheetEl = () => document.getElementById("sheet");
  const paint = () => {
    const el = sheetEl();
    if (el) el.innerHTML = permissionsSheetHtml(rows());
  };
  openSheet(permissionsSheetHtml(rows()));
  const sheet = sheetEl();
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-act],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.dataset.act === "awake") {
      setKeepAwake(!keepAwakeOn(storage), storage);
      onKeepAwake(keepAwakeOn(storage));
      return paint();
    }
    if (t.dataset.act === "sounds") {
      setSounds(!soundsOn(storage), storage);
      return paint();
    }
    if (t.dataset.act === "unblock") {
      onUnblock();
      return;
    }
    if (t.dataset.act === "allow") {
      Promise.resolve(globalThis.Notification?.requestPermission?.()).finally(paint);
    }
  };
}
