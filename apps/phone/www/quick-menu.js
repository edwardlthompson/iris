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
 * Where the pinned chips live: always behind the pin button, in the menu, in every orientation. They are never
 * drawn above the message box, and the pin button stays visible.
 */
export function placeQuickChips({ chips, menu, btn }) {
  if (!chips || !menu) return;
  if (chips.parentNode !== menu) menu.appendChild(chips);
  if (btn) btn.hidden = false;
}
