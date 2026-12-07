/** Quick actions on a right-clicked or long-pressed gallery image. */
export const GALLERY_MENU_ACTIONS = [
  { id: "save", label: "Save…" },
  { id: "prompt", label: "Edit prompt" },
  { id: "retry", label: "Retry" },
  { id: "upscale", label: "Upscale ×2" },
  { id: "delete", label: "Delete" },
];

/** A safe download name from the receipt prompt and id. */
export function galleryFileName(receipt) {
  const stem = String(receipt?.prompt || "iris-image")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const id = String(receipt?.id || "img").replace(/[^A-Za-z0-9._-]/g, "");
  return `${stem || "iris-image"}-${id}.png`;
}

/** Sheet markup for the right-click / long-press menu. */
export function galleryMenuHtml(receipt, esc) {
  const buttons = GALLERY_MENU_ACTIONS.map(
    (a) =>
      `<button type="button" class="imgBtn${a.id === "delete" ? "" : a.id === "save" ? " imgPrimary" : ""}" data-gallery-action="${a.id}">${esc(a.label)}</button>`,
  ).join("");
  return `<h3>Image</h3><p class="imgNote" style="user-select:text">${esc(receipt?.prompt || "")}</p>${buttons}<button type="button" class="imgBtn" data-close>Cancel</button>`;
}

/** Base64 payload from a data:image URL already held in the gallery map. */
export function base64FromDataUrl(src) {
  if (!src || typeof src !== "string") return null;
  const i = src.indexOf(",");
  return i >= 0 ? src.slice(i + 1) : null;
}
