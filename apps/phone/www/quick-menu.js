/**
 * The pinned quick actions menu. One icon button in the composer opens it. It closes when a pinned action runs,
 * or when the reader taps anywhere else. Pinning from the menu keeps it open, so the new pin can be seen.
 */
export function bindQuickMenu(btn, menu, doc = globalThis.document) {
  if (!btn || !menu) return { close() {}, isOpen: () => false };
  const set = (open) => {
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.classList.toggle("on", open);
  };
  const isOpen = () => !menu.hidden;

  btn.addEventListener("click", () => set(menu.hidden));

  doc?.addEventListener("click", (ev) => {
    if (menu.hidden) return;
    const target = ev.target;
    if (btn.contains(target)) return;
    if (menu.contains(target)) {
      // A tap on a pinned action runs it, so the menu closes. Remove and Pin stay open.
      const pill = target.closest?.(".qcPill");
      if (pill && !target.closest("[data-chip-rm],[data-chip-save]")) set(false);
      return;
    }
    set(false);
  });

  return { close: () => set(false), isOpen };
}

/**
 * Where the pinned chips live. Portrait keeps them behind the pin button, in the menu. Landscape has the width,
 * so every chip shows in full in a row just above the message box, and the pin button hides.
 * `landscape` is a MediaQueryList (or anything with `matches` and `addEventListener("change")`).
 */
export function placeQuickChips({ chips, menu, row, btn, close, landscape }) {
  if (!chips || !menu || !row || !landscape) return () => {};
  const place = () => {
    const wide = Boolean(landscape.matches);
    if (wide) {
      close?.();
      if (chips.parentNode !== row) row.appendChild(chips);
    } else if (chips.parentNode !== menu) {
      menu.appendChild(chips);
    }
    row.hidden = !wide;
    if (btn) btn.hidden = wide;
  };
  place();
  landscape.addEventListener?.("change", place);
  return place;
}
