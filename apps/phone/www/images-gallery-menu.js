/** Quick actions on a right-clicked or long-pressed gallery image. */
export const GALLERY_MENU_ACTIONS = [
  { id: "save", label: "Save…" },
  { id: "fav", label: "⭐ Favourite" },
  { id: "prompt", label: "Edit prompt" },
  { id: "copySettings", label: "📋 Copy settings" },
  { id: "retry", label: "Retry" },
  { id: "vary", label: "Vary (same seed)" },
  { id: "compare", label: "◫ Compare slider" },
  { id: "reference", label: "Use as reference" },
  { id: "upscale", label: "Upscale ×2" },
  { id: "upscale4", label: "Upscale ×4" },
  { id: "removeBg", label: "✂ Remove BG" },
  { id: "exportSvg", label: "📐 Export SVG" },
  { id: "metadata", label: "ℹ Metadata" },
  { id: "delete", label: "Delete" },
];

/** The upscale request for a gallery image at 2 or 4. Size doubles or quadruples, capped at 8192. */
export function upscaleRequest(receipt, scale) {
  const cap = (n) => Math.min(8192, n);
  return {
    prompt: receipt?.prompt || "upscale",
    engine: "auto",
    op: "upscale",
    inputImageId: receipt?.id,
    scale,
    width: cap((receipt?.width || 1024) * scale),
    height: cap((receipt?.height || 1024) * scale),
  };
}

/**
 * The reference for img2img taken from a gallery image. The image is already stored on the host, so only its id is
 * needed. Null when the row has no id. The name is the prompt, cut to the host's 120-character limit.
 */
export function referenceFromReceipt(receipt) {
  if (!receipt?.id) return null;
  const name = String(receipt.prompt || receipt.id).slice(0, 120);
  return { id: receipt.id, name };
}

/** A new image from the same prompt, engine and seed, so the user can compare variations. Only known fields are sent. */
export function varyRequest(receipt) {
  return {
    prompt: receipt?.prompt || "",
    engine: receipt?.engineId || "auto",
    width: receipt?.width,
    height: receipt?.height,
    ...(receipt?.steps ? { steps: receipt.steps } : {}),
    ...(receipt?.model ? { model: receipt.model } : {}),
    ...(Number.isFinite(receipt?.seed) ? { seed: receipt.seed } : {}),
  };
}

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

/** Gallery rows whose prompt contains the query, ignoring case and surrounding spaces. An empty query keeps every row. */
export function filterReceipts(receipts, query) {
  const list = Array.isArray(receipts) ? receipts : [];
  const q = String(query ?? "")
    .trim()
    .toLowerCase();
  if (!q) return list;
  return list.filter((r) =>
    `${r?.prompt || ""} ${r?.model || ""} ${r?.engineId || ""} ${(r?.tags || []).join(" ")}`
      .toLowerCase()
      .includes(q),
  );
}

/**
 * The selected rows that can be saved to the gallery folder. Unrestricted images stay encrypted inside Iris,
 * so they are counted as skipped. Ids with no matching row are ignored.
 */
export function bulkSavable(receipts, selectedIds) {
  const list = Array.isArray(receipts) ? receipts : [];
  const picked = list.filter((r) => selectedIds?.has?.(r?.id));
  const savable = picked.filter((r) => r.contentMode !== "unrestricted");
  return { savable, skipped: picked.length - savable.length };
}

/**
 * The index of the next image one step `dir` (-1 or 1) from `at` that has its picture loaded, or -1 when there is none.
 * The preview flips only between images it can show.
 */
export function neighbourWithPicture(list, at, dir, hasPicture) {
  if (!Array.isArray(list) || at < 0 || (dir !== 1 && dir !== -1)) return -1;
  for (let i = at + dir; i >= 0 && i < list.length; i += dir) {
    if (hasPicture(list[i])) return i;
  }
  return -1;
}

/** The step a sideways swipe of `dx` pixels makes: 1 for a swipe left (next), -1 for right (previous), 0 for a short drag. */
export function swipeStep(dx, threshold = 50) {
  if (!Number.isFinite(dx) || Math.abs(dx) < threshold) return 0;
  return dx < 0 ? 1 : -1;
}

/** The sheet that asks before a bulk delete. Nothing is removed until its Delete button is tapped. */
export function bulkDeleteHtml(count, esc, closeHtml = "") {
  const what = `${count} image${count === 1 ? "" : "s"}`;
  return (
    `<h3>Delete ${esc(what)}?</h3>` +
    `<p class="imgNote">They are removed from this PC. This cannot be undone.</p>` +
    `<button type="button" class="imgBtn imgPrimary" data-bulk-delete>Delete ${esc(what)}</button>` +
    closeHtml
  );
}

/** Render a 2x2 Midjourney-style U1-U4 / V1-V4 quick action bar for the latest 4 images (E-044). */
export function gridActionsHtml(receipts = []) {
  const four = Array.isArray(receipts) ? receipts.slice(0, 4) : [];
  if (four.length < 2) return "";
  const u = four.map((r, i) => `<button type="button" class="smBtn" data-grid-u="${r.id}">U${i + 1}</button>`).join("");
  const v = four.map((r, i) => `<button type="button" class="smBtn" data-grid-v="${r.id}">V${i + 1}</button>`).join("");
  return `<div class="imgRow" style="gap:4px;flex-wrap:wrap;margin:6px 0">${u}${v}</div>`;
}
