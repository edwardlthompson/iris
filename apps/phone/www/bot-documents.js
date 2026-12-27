import { exportFileName } from "./export-file-name.js";

/** A short size for a document chip: "812 B", "14 KB", "2.1 MB". */
export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Saves a document the host sent (base64 bytes).
 * - Android: opens the system file picker through IrisLink.
 * - Tauri Desktop / desktop fallback: saves to ~/Downloads via host when WebView2 blocks blob downloads.
 * - Desktop browser: tries showSaveFilePicker (if gesture-valid) or Blob <a download>.
 */
export async function saveBotDocument(
  { filename: rawName, mime, base64 },
  win = globalThis,
  opts = {},
) {
  const filename = exportFileName(rawName);
  const isTauri = Boolean(
    win.__TAURI__ ||
      win.__TAURI_INTERNALS__ ||
      win.location?.hostname === "tauri.localhost" ||
      win.location?.protocol === "tauri:",
  );
  // Check Tauri BEFORE Capacitor IrisLink: desktop shims IrisLink.saveDocument as a reject stub.
  if (isTauri && typeof win.__TAURI_INTERNALS__?.invoke === "function") {
    const status = await win.__TAURI_INTERNALS__.invoke("save_file_dialog", { filename, base64 });
    return status === "cancelled" ? "cancelled" : "saved";
  }
  if (isTauri && typeof opts.onHostSave === "function") {
    opts.onHostSave({ filename, mime, base64 });
    return "saved";
  }
  const nativeSave = win.Capacitor?.Plugins?.IrisLink?.saveDocument;
  if (typeof nativeSave === "function") {
    const res = await nativeSave({ filename, mime, base64 });
    return res?.saved ? "saved" : "cancelled";
  }
  const bytes = Uint8Array.from(win.atob(base64), (c) => c.charCodeAt(0));
  if (typeof win.showSaveFilePicker === "function") {
    try {
      const handle = await win.showSaveFilePicker({ suggestedName: filename });
      const writable = await handle.createWritable();
      await writable.write(new win.Blob([bytes], { type: mime }));
      await writable.close();
      return "saved";
    } catch (err) {
      if (err?.name === "AbortError") return "cancelled";
      /* SecurityError (expired gesture after WS round-trip): fall through to Blob/host download */
    }
  }
  if (win.URL?.createObjectURL && win.document?.createElement) {
    const url = win.URL.createObjectURL(new win.Blob([bytes], { type: mime }));
    const link = win.document.createElement("a");
    link.href = url;
    link.download = filename;
    win.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => win.URL.revokeObjectURL(url), 1000);
    return "downloaded";
  }
  if (typeof opts.onHostSave === "function") {
    opts.onHostSave({ filename, mime, base64 });
    return "saved";
  }
  return "cancelled";
}
