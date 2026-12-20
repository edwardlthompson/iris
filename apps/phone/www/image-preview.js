import { swipeStep } from "./images-gallery-menu.js";

const STEP_STYLE =
  "position:absolute;top:50%;transform:translateY(-50%);width:48px;height:48px;border-radius:999px;border:0;background:rgba(0,0,0,0.4);color:#fff;font-size:30px;line-height:1;cursor:pointer;";
const STEP_BUTTONS =
  `<button type="button" data-pv="prev" aria-label="Previous image" style="${STEP_STYLE}left:12px;">‹</button>` +
  `<button type="button" data-pv="next" aria-label="Next image" style="${STEP_STYLE}right:12px;">›</button>`;

/** Full-screen image preview lightbox shared by the Images gallery and Bots inline images. */
export function openImagePreview({
  src,
  alt = "",
  caption = "",
  onSave = null,
  onEditPrompt = null,
  onReceipt = null,
  onStep = null,
  doc = document,
} = {}) {
  if (!src || !doc?.body) return null;
  doc.getElementById("irisImgPreview")?.remove();

  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );

  const overlay = doc.createElement("div");
  overlay.id = "irisImgPreview";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:9500;background:rgba(6,9,15,0.94);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:max(14px,env(safe-area-inset-top)) 14px max(14px,env(safe-area-inset-bottom));gap:10px;box-sizing:border-box;";

  const actions = [
    onSave ? `<button type="button" class="imgBtn imgPrimary" data-pv="save">Save…</button>` : "",
    onEditPrompt ? `<button type="button" class="imgBtn" data-pv="prompt">Edit prompt</button>` : "",
    onReceipt ? `<button type="button" class="imgBtn" data-pv="receipt">Receipt</button>` : "",
    `<button type="button" class="imgBtn" data-pv="close">Close</button>`,
  ]
    .filter(Boolean)
    .join("");

  overlay.innerHTML =
    `<img src="${esc(src)}" alt="${esc(alt)}" style="max-width:100%;max-height:calc(100vh - 130px);object-fit:contain;border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,0.6);" />` +
    (caption
      ? `<p class="imgNote" style="max-width:720px;margin:0;text-align:center;color:#d6deeb;user-select:text;">${esc(caption)}</p>`
      : "") +
    `<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">${actions}</div>`;

  const close = () => {
    doc.removeEventListener("keydown", onKey);
    overlay.remove();
  };
  // onStep opens the picture it moves to; this overlay closes only when it did, so an end of the gallery keeps it open.
  const step = (dir) => {
    if (onStep?.(dir)) close();
  };
  const onKey = (ev) => {
    if (ev.key === "Escape") close();
    if (ev.key === "ArrowLeft" && onStep) step(-1);
    if (ev.key === "ArrowRight" && onStep) step(1);
  };
  doc.addEventListener("keydown", onKey);
  let touchX = null;
  overlay.addEventListener(
    "touchstart",
    (ev) => {
      touchX = ev.touches[0]?.clientX ?? null;
    },
    { passive: true },
  );
  overlay.addEventListener("touchend", (ev) => {
    const start = touchX;
    touchX = null;
    if (start === null || !onStep) return;
    const dir = swipeStep((ev.changedTouches[0]?.clientX ?? start) - start);
    if (dir) step(dir);
  });

  overlay.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-pv]");
    if (btn) {
      const act = btn.dataset.pv;
      if (act === "close") return close();
      if (act === "prev") return step(-1);
      if (act === "next") return step(1);
      if (act === "save") return void onSave?.();
      if (act === "prompt") {
        close();
        return void onEditPrompt?.();
      }
      if (act === "receipt") {
        close();
        return void onReceipt?.();
      }
    }
    if (ev.target === overlay) close();
  });

  if (onStep) overlay.insertAdjacentHTML("beforeend", STEP_BUTTONS);
  doc.body.appendChild(overlay);
  return { close };
}
