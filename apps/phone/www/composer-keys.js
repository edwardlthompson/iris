// Chat composer keys, pure (no DOM). On a keyboard, Enter sends and Shift+Enter starts a new line. On a touch screen the
// Send button is how a message is sent, so Enter starts a new line there and a message can have paragraphs. While an
// input method is still composing text, Enter belongs to it.

/**
 * What a keydown in the composer should do: "send" (Enter on a keyboard), "newline" (Shift+Enter, or Enter on a touch
 * screen, where the browser inserts the line break itself), or "default" (leave the key alone).
 */
export function composerKeyAction(ev, { touch = false } = {}) {
  if (!ev || ev.key !== "Enter" || ev.isComposing) return "default";
  if (ev.shiftKey || touch) return "newline";
  return "send";
}
