/**
 * Saves a gallery PNG via Android ACTION_CREATE_DOCUMENT, Chromium Save As, or a download link.
 * Mirrors ladder-view / bot-documents so Desktop and Android both get a folder/file picker.
 */
export async function saveGalleryImage({ filename, base64 }, win = globalThis, opts = {}) {
  const nativeSave = win.Capacitor?.Plugins?.IrisLink?.saveImage;
  if (typeof nativeSave === "function") {
    const res = await nativeSave({ filename, base64 });
    return res?.saved ? "saved" : "cancelled";
  }
  const isTauri = Boolean(
    win.__TAURI__ ||
      win.__TAURI_INTERNALS__ ||
      win.location?.hostname === "tauri.localhost" ||
      win.location?.protocol === "tauri:",
  );
  if (isTauri && typeof win.__TAURI_INTERNALS__?.invoke === "function") {
    const status = await win.__TAURI_INTERNALS__.invoke("save_file_dialog", { filename, base64 });
    return status === "cancelled" ? "cancelled" : "saved";
  }
  if (isTauri && typeof opts.onHostSave === "function") {
    opts.onHostSave({ filename, mime: "image/png", base64 });
    return "saved";
  }
  const bytes = Uint8Array.from(win.atob(base64), (c) => c.charCodeAt(0));
  if (typeof win.showSaveFilePicker === "function") {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: "PNG Image", accept: { "image/png": [".png"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(new win.Blob([bytes], { type: "image/png" }));
      await writable.close();
      return "saved";
    } catch (err) {
      if (err?.name === "AbortError") return "cancelled";
    }
  }
  if (win.URL?.createObjectURL && win.document?.createElement) {
    const url = win.URL.createObjectURL(new win.Blob([bytes], { type: "image/png" }));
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
    opts.onHostSave({ filename, mime: "image/png", base64 });
    return "saved";
  }
  return "cancelled";
}
