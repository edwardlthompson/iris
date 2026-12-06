/** A short size for a document chip: "812 B", "14 KB", "2.1 MB". */
export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Saves a document the host sent (base64 bytes). On Android it opens the system file picker through IrisLink; in a
 * browser it downloads the file. Resolves to "saved", "cancelled" or "downloaded".
 */
export async function saveBotDocument({ filename, mime, base64 }, win = globalThis) {
  const nativeSave = win.Capacitor?.Plugins?.IrisLink?.saveDocument;
  if (typeof nativeSave === "function") {
    const res = await nativeSave({ filename, mime, base64 });
    return res?.saved ? "saved" : "cancelled";
  }
  const bytes = Uint8Array.from(win.atob(base64), (c) => c.charCodeAt(0));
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
