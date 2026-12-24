import { exportFileName } from "./export-file-name.js";

/**
 * Saves a gallery PNG via Android ACTION_CREATE_DOCUMENT, Chromium Save As, or a download link.
 * Mirrors ladder-view / bot-documents so Desktop and Android both get a folder/file picker.
 */
function detectImageFormat(base64, fallbackName) {
  const head = String(base64 || "").slice(0, 20);
  if (head.startsWith("/9j/")) return { mime: "image/jpeg", ext: "jpg" };
  if (head.startsWith("UklGR")) return { mime: "image/webp", ext: "webp" };
  if (head.startsWith("iVBOR")) return { mime: "image/png", ext: "png" };
  const lower = String(fallbackName || "").toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return { mime: "image/jpeg", ext: "jpg" };
  if (lower.endsWith(".webp")) return { mime: "image/webp", ext: "webp" };
  return { mime: "image/png", ext: "png" };
}

export async function saveGalleryImage({ filename, base64 }, win = globalThis, opts = {}) {
  const fmt = detectImageFormat(base64, filename);
  const resolvedName = exportFileName(String(filename || `iris.${fmt.ext}`).replace(/\.(png|jpe?g|webp)$/i, `.${fmt.ext}`));
  const nativeSave = win.Capacitor?.Plugins?.IrisLink?.saveImage;
  if (typeof nativeSave === "function") {
    const res = await nativeSave({ filename: resolvedName, base64 });
    return res?.saved ? "saved" : "cancelled";
  }
  const isTauri = Boolean(
    win.__TAURI__ ||
      win.__TAURI_INTERNALS__ ||
      win.location?.hostname === "tauri.localhost" ||
      win.location?.protocol === "tauri:",
  );
  if (isTauri && typeof win.__TAURI_INTERNALS__?.invoke === "function") {
    const status = await win.__TAURI_INTERNALS__.invoke("save_file_dialog", { filename: resolvedName, base64 });
    return status === "cancelled" ? "cancelled" : "saved";
  }
  if (isTauri && typeof opts.onHostSave === "function") {
    opts.onHostSave({ filename: resolvedName, mime: fmt.mime, base64 });
    return "saved";
  }
  const bytes = Uint8Array.from(win.atob(base64), (c) => c.charCodeAt(0));
  if (typeof win.showSaveFilePicker === "function") {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: resolvedName,
        types: [{ description: `${fmt.ext.toUpperCase()} Image`, accept: { [fmt.mime]: [`.${fmt.ext}`] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(new win.Blob([bytes], { type: fmt.mime }));
      await writable.close();
      return "saved";
    } catch (err) {
      if (err?.name === "AbortError") return "cancelled";
    }
  }
  if (win.URL?.createObjectURL && win.document?.createElement) {
    const url = win.URL.createObjectURL(new win.Blob([bytes], { type: fmt.mime }));
    const link = win.document.createElement("a");
    link.href = url;
    link.download = resolvedName;
    win.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => win.URL.revokeObjectURL(url), 1000);
    return "downloaded";
  }
  if (typeof opts.onHostSave === "function") {
    opts.onHostSave({ filename: resolvedName, mime: fmt.mime, base64 });
    return "saved";
  }
  return "cancelled";
}
