/**
 * The live Files view. After an agent turn the host says which files changed. The open file reloads when it is one
 * of them, and only while the file view (not a diff) is on screen. Plain functions, so the tests can run them.
 */

/** Forward slashes and no leading "./", so a name written either way matches. */
export function normalizeWorkspaceName(name) {
  return String(name || "").replace(/\\/g, "/").replace(/^\.\//, "");
}

/**
 * The name of the open file to reload, or null. Reloads only when the file view is on screen with a file open, and
 * that file is in the changed list the host sent.
 */
export function openFileToReload({ view, openName, changed }) {
  if (view !== "file") return null;
  const open = normalizeWorkspaceName(openName);
  if (!open) return null;
  return (changed || []).some((f) => normalizeWorkspaceName(f?.name) === open) ? open : null;
}

/** Runs `update` and puts the scroll position back, so a reload does not jump the reader to the top. */
export function withScrollKept(el, update) {
  if (!el) return update();
  const top = el.scrollTop;
  const result = update();
  el.scrollTop = top;
  return result;
}
