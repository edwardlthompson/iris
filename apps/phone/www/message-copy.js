// Long-press a chat message to copy its whole text in one go. The helpers touch the DOM only through the element they are
// given, so the node tests cover them. chat-ui.js attaches the press to each sent message and each reply.

/** How long a press must hold still before it counts as a long press. */
export const LONG_PRESS_MS = 500;
/** How far a pointer may move before the press counts as a scroll instead. */
export const MOVE_TOLERANCE_PX = 10;

/**
 * Copies text to the clipboard: the async clipboard API first, then a hidden text area with the copy command. Resolves
 * true when the text is on the clipboard. Empty text is never copied.
 */
function execCopy(value, doc) {
  if (!doc?.body || typeof doc.execCommand !== "function") return false;
  const area = doc.createElement("textarea");
  area.value = value;
  area.style.position = "fixed";
  area.style.left = "-9999px";
  area.style.top = "0";
  doc.body.appendChild(area);
  area.focus?.({ preventScroll: true });
  area.select();
  area.setSelectionRange?.(0, value.length);
  let ok = false;
  try {
    ok = doc.execCommand("copy") === true;
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

export async function copyText(
  text,
  { clipboard = globalThis.navigator?.clipboard, doc = globalThis.document } = {},
) {
  const value = String(text ?? "");
  if (!value) return false;
  // On HTTP LAN origins (e.g. phone -> PC), navigator.clipboard rejects asynchronously and drops the tap gesture;
  // try synchronous execCommand first when not in a secure context so Android WebView keeps the gesture.
  if (globalThis.isSecureContext === false && execCopy(value, doc)) return true;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(value);
      return true;
    } catch {
      /* A refused write falls through to the copy command. */
    }
  }
  return execCopy(value, doc);
}

/**
 * Attaches a long press to an element. Holding still for LONG_PRESS_MS copies getText() and calls onCopied(ok). A quick
 * tap, a drag past the tolerance, a cancelled touch, or a secondary button does nothing. While a press is in progress the
 * system menu is blocked, because the copy replaces it. Returns a function that removes the listeners.
 */
export function bindLongPressCopy(
  el,
  { getText, onCopied = () => {}, copy = copyText, delayMs = LONG_PRESS_MS } = {},
) {
  let timer = null;
  let start = null;
  let pressing = false;

  const clear = () => {
    if (timer !== null) globalThis.clearTimeout(timer);
    timer = null;
    start = null;
  };
  const release = () => {
    clear();
    pressing = false;
  };
  const onDown = (ev) => {
    if ((ev.button ?? 0) !== 0) return;
    clear();
    pressing = true;
    start = { x: ev.clientX ?? 0, y: ev.clientY ?? 0 };
    timer = globalThis.setTimeout(async () => {
      timer = null;
      let ok = false;
      try {
        ok = await copy(getText());
      } catch {
        ok = false;
      }
      onCopied(ok);
    }, delayMs);
  };
  const onMove = (ev) => {
    if (!start) return;
    const dx = (ev.clientX ?? 0) - start.x;
    const dy = (ev.clientY ?? 0) - start.y;
    if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) clear();
  };
  const onContextMenu = (ev) => {
    if (pressing) ev.preventDefault?.();
  };

  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("pointerleave", release);
  el.addEventListener("contextmenu", onContextMenu);
  return () => {
    release();
    el.removeEventListener("pointerdown", onDown);
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", release);
    el.removeEventListener("pointercancel", release);
    el.removeEventListener("pointerleave", release);
    el.removeEventListener("contextmenu", onContextMenu);
  };
}
