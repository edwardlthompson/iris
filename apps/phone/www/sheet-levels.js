/**
 * The menu levels of the open sheet: the one on screen, and the ones it was opened from.
 * Back steps down one level; the top level closes the sheet. Pure, so the rules are tested without a page:
 * shell.js does the drawing.
 *
 * A level is `{ key, redraw }`. `key` names the menu: a level with the same key as the one on screen is a
 * redraw of it, and replaces it. A level with a different key opens over it, and the one underneath is kept.
 * `redraw` draws the level again, which is how Back returns to it.
 */
export function createSheetLevels() {
  let open = null; // { key, redraw } of the level on screen, or null when no sheet is open
  const under = []; // the levels underneath it, bottom first, each also holding the page it drew

  return {
    /**
     * A level is being drawn. Returns "open" (nothing was open), "replace" (a redraw, or Back drawing a level
     * again) or "push" (a level opened over another, which is kept). `snapshot` is read only on a push.
     */
    show(level, { restoring = false, snapshot = () => ({}) } = {}) {
      const key = level.key ?? null;
      const next = { key, redraw: level.redraw ?? null };
      if (!open) {
        open = next;
        under.length = 0;
        return "open";
      }
      if (restoring || key === open.key) {
        open = next;
        return "replace";
      }
      under.push({ ...open, ...snapshot() });
      open = next;
      return "push";
    },
    /** Back: the level underneath becomes the one on screen. Returns it, or null at the top (the caller closes). */
    back() {
      const parent = under.pop();
      if (!parent) return null;
      open = { key: parent.key, redraw: parent.redraw };
      return parent;
    },
    /** Dismiss: nothing is open and no level is kept. */
    dismiss() {
      open = null;
      under.length = 0;
    },
    /** The level on screen, as { key, redraw }, or null when no sheet is open. */
    current() {
      return open ? { ...open } : null;
    },
    isOpen() {
      return open !== null;
    },
    /** How many levels are kept underneath the one on screen. */
    depth() {
      return under.length;
    },
  };
}
