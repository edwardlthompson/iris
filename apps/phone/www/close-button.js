/**
 * The Close button a sheet shows. Only the PWA has one: the Android app and the desktop app close sheets with
 * Back and Esc, so they do not need it (row 75).
 */
import { isNativeApp } from "./native-link.js";

/** Whether the page runs in the desktop shell (Tauri). The same test as boot.js. */
export function inDesktopShell(win = globalThis) {
  return Boolean(win.__TAURI_INTERNALS__ || win.__TAURI__ || win.location?.hostname === "tauri.localhost");
}

/** The Close button's HTML: empty in the Android app and the desktop app. `cls` is the sheet's own button class. */
export function closeButtonHtml({ native = isNativeApp(), desktop = inDesktopShell(), cls = "opt" } = {}) {
  if (native || desktop) return "";
  return `<button type="button" class="${cls}" data-close>Close</button>`;
}
