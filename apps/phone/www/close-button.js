/**
 * The Close button a sheet shows across all platforms (PWA, Android, and Desktop).
 */

/** Whether the page runs in the desktop shell (Tauri). The same test as boot.js. */
export function inDesktopShell(win = globalThis) {
  return Boolean(win.__TAURI_INTERNALS__ || win.__TAURI__ || win.location?.hostname === "tauri.localhost");
}

/** The Close button's HTML: shown across all platforms (PWA, Android, and Desktop). `cls` is the sheet's own button class. */
export function closeButtonHtml({ cls = "opt" } = {}) {
  return `<button type="button" class="${cls}" data-close>Close</button>`;
}
