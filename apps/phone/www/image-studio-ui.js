/** Image Studio drawer UI: seed and negative prompt, and the before/after compare sheet. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { studioRequestFields } from "./images-tab-model.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The Studio drawer. Only the seed and the negative prompt reach the engine, so only they are shown. */
export function studioDrawerHtml() {
  return `
    <details class="studioDrawer">
      <summary>Studio Controls (Seed, Negative prompt)</summary>
      <div class="studioGrid">
        <input id="stNeg" class="uxInput" placeholder="Negative prompt (e.g. blurry, extra fingers)">
        <div class="uxRow" style="gap:6px">
          <input id="stSeed" class="uxInput" type="number" placeholder="Seed (-1 random)" value="-1">
        </div>
      </div>
    </details>`;
}

/** The seed and negative prompt the drawer holds, as request fields for image_generate. */
export function readStudioRequest(root) {
  return studioRequestFields(root.querySelector("#stSeed")?.value, root.querySelector("#stNeg")?.value);
}

export function showSplitCompareSheet(beforeUrl, afterUrl, metadata = {}) {
  const metaRows = Object.entries(metadata)
    .map(([k, v]) => `<div><b>${esc(k)}:</b> <code>${esc(v)}</code></div>`)
    .join("");
  const body = openSheet(
    `<h3>Before / After & PNG Metadata</h3>` +
      `<div style="position:relative;overflow:hidden;border-radius:10px">` +
      `<img src="${esc(afterUrl)}" style="width:100%;display:block">` +
      `<img id="splitBefore" src="${esc(beforeUrl)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;clip-path:inset(0 50% 0 0)">` +
      `</div>` +
      `<input id="splitSlider" type="range" min="0" max="100" value="50" style="width:100%;margin:8px 0">` +
      (metaRows ? `<div class="setGuide">${metaRows}</div>` : "") +
      closeButtonHtml(),
  );
  body.querySelector("#splitSlider")?.addEventListener("input", (e) => {
    const pct = 100 - Number(e.target.value);
    const img = body.querySelector("#splitBefore");
    if (img) img.style.clipPath = `inset(0 ${pct}% 0 0)`;
  });
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
}
