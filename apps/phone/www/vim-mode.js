/**
 * Optional Vim input mode for the Iris composer (#text) with a live status line pill
 * (NORMAL / INSERT / VISUAL) and standard motions/edits.
 */

const STORAGE_KEY = "iris_vim_mode";

export function isVimEnabled() {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setVimEnabled(on) {
  try {
    if (typeof localStorage !== "undefined") {
      if (on) localStorage.setItem(STORAGE_KEY, "1");
      else localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function attachVimMode(textarea, statusEl, { onSend } = {}) {
  if (!textarea || !statusEl) return { refresh() {} };
  let mode = "INSERT";
  let pending = "";
  let yankBuf = "";
  let undoStack = [];

  function saveUndo() {
    undoStack.push({ val: textarea.value, pos: textarea.selectionStart });
    if (undoStack.length > 40) undoStack.shift();
  }

  function renderStatus() {
    const enabled = isVimEnabled();
    statusEl.hidden = !enabled;
    if (!enabled) return;
    const badge = pending ? `${mode} (${pending})` : mode;
    statusEl.textContent = `VIM · ${badge}`;
    statusEl.dataset.vimMode = mode.toLowerCase();
  }

  function setMode(next) {
    mode = next;
    pending = "";
    renderStatus();
  }

  function moveWordForward(val, pos) {
    const m = val.slice(pos).match(/^\S*\s+/);
    return m ? Math.min(val.length, pos + m[0].length) : val.length;
  }

  function moveWordBack(val, pos) {
    const head = val.slice(0, pos);
    const m = head.match(/\S+\s*$/);
    return m ? Math.max(0, pos - m[0].length) : 0;
  }

  function lineBounds(val, pos) {
    const start = val.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
    let end = val.indexOf("\n", pos);
    if (end < 0) end = val.length;
    return { start, end };
  }

  textarea.addEventListener("keydown", (ev) => {
    if (!isVimEnabled()) return;

    if (ev.key === "Escape") {
      if (mode !== "NORMAL") {
        ev.preventDefault();
        setMode("NORMAL");
      }
      return;
    }

    if (mode === "INSERT") {
      if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        onSend?.();
      }
      return;
    }

    // NORMAL or VISUAL mode
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const val = textarea.value;
    const pos = textarea.selectionStart ?? 0;

    if (ev.key === ":") {
      ev.preventDefault();
      pending = ":";
      renderStatus();
      return;
    }
    if (pending === ":") {
      ev.preventDefault();
      if (ev.key === "w" || ev.key === "Enter") {
        pending = "";
        renderStatus();
        if (ev.key === "w") {
          pending = ":w";
          renderStatus();
          return;
        }
        onSend?.();
        return;
      }
      pending = "";
      renderStatus();
      return;
    }
    if (pending === ":w" && ev.key === "Enter") {
      ev.preventDefault();
      pending = "";
      renderStatus();
      onSend?.();
      return;
    }

    ev.preventDefault();

    if (pending === "d" && ev.key === "d") {
      saveUndo();
      const { start, end } = lineBounds(val, pos);
      const cutEnd = end < val.length ? end + 1 : end;
      yankBuf = val.slice(start, cutEnd);
      textarea.value = val.slice(0, start) + val.slice(cutEnd);
      textarea.setSelectionRange(start, start);
      pending = "";
      renderStatus();
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (pending === "y" && ev.key === "y") {
      const { start, end } = lineBounds(val, pos);
      yankBuf = val.slice(start, end < val.length ? end + 1 : end);
      pending = "";
      renderStatus();
      return;
    }

    pending = "";
    switch (ev.key) {
      case "i":
        setMode("INSERT");
        break;
      case "a":
        textarea.setSelectionRange(Math.min(val.length, pos + 1), Math.min(val.length, pos + 1));
        setMode("INSERT");
        break;
      case "I": {
        const { start } = lineBounds(val, pos);
        textarea.setSelectionRange(start, start);
        setMode("INSERT");
        break;
      }
      case "A": {
        const { end } = lineBounds(val, pos);
        textarea.setSelectionRange(end, end);
        setMode("INSERT");
        break;
      }
      case "o": {
        saveUndo();
        const { end } = lineBounds(val, pos);
        textarea.value = val.slice(0, end) + "\n" + val.slice(end);
        textarea.setSelectionRange(end + 1, end + 1);
        setMode("INSERT");
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        break;
      }
      case "v":
        setMode(mode === "VISUAL" ? "NORMAL" : "VISUAL");
        break;
      case "h":
        textarea.setSelectionRange(Math.max(0, pos - 1), Math.max(0, pos - 1));
        break;
      case "l":
        textarea.setSelectionRange(Math.min(val.length, pos + 1), Math.min(val.length, pos + 1));
        break;
      case "0": {
        const { start } = lineBounds(val, pos);
        textarea.setSelectionRange(start, start);
        break;
      }
      case "$": {
        const { end } = lineBounds(val, pos);
        textarea.setSelectionRange(end, end);
        break;
      }
      case "w": {
        const next = moveWordForward(val, pos);
        textarea.setSelectionRange(next, next);
        break;
      }
      case "b": {
        const prev = moveWordBack(val, pos);
        textarea.setSelectionRange(prev, prev);
        break;
      }
      case "x": {
        if (pos < val.length) {
          saveUndo();
          yankBuf = val[pos];
          textarea.value = val.slice(0, pos) + val.slice(pos + 1);
          textarea.setSelectionRange(pos, pos);
          textarea.dispatchEvent(new Event("input", { bubbles: true }));
        }
        break;
      }
      case "p": {
        if (yankBuf) {
          saveUndo();
          textarea.value = val.slice(0, pos) + yankBuf + val.slice(pos);
          const next = pos + yankBuf.length;
          textarea.setSelectionRange(next, next);
          textarea.dispatchEvent(new Event("input", { bubbles: true }));
        }
        break;
      }
      case "u": {
        const prev = undoStack.pop();
        if (prev) {
          textarea.value = prev.val;
          textarea.setSelectionRange(prev.pos, prev.pos);
          textarea.dispatchEvent(new Event("input", { bubbles: true }));
        }
        break;
      }
      case "d":
      case "y":
        pending = ev.key;
        renderStatus();
        break;
      default:
        renderStatus();
        break;
    }
  });

  renderStatus();
  return {
    refresh: renderStatus,
    toggle() {
      setVimEnabled(!isVimEnabled());
      mode = isVimEnabled() ? "NORMAL" : "INSERT";
      pending = "";
      renderStatus();
      return isVimEnabled();
    },
  };
}
