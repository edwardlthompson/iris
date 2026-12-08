/** Image Studio drawer UI: Composer essentials, mask inpainting canvas, conditioning, gallery filter & split compare. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function studioDrawerHtml() {
  const aspects = ["1:1", "16:9", "9:16", "4:3", "3:2", "21:9"];
  return `
    <details class="studioDrawer">
      <summary>Studio Controls (Seed, Negative, Inpaint, LoRA, Video)</summary>
      <div class="studioGrid">
        <input id="stNeg" class="uxInput" placeholder="Negative prompt (e.g. blurry, extra fingers)">
        <div class="uxRow" style="gap:6px">
          <input id="stSeed" class="uxInput" type="number" placeholder="Seed (-1 random)" value="-1">
          <input id="stCfg" class="uxInput" type="number" step="0.5" placeholder="CFG" value="7">
          <input id="stDenoise" class="uxInput" type="number" step="0.05" min="0" max="1" placeholder="Denoise" value="0.75">
        </div>
        <div class="followUpRow">${aspects.map((a, i) => `<button type="button" class="followChip${i === 0 ? " active" : ""}" data-st-aspect="${a}">${a}</button>`).join("")}</div>
        <div class="uxRow" style="gap:8px;flex-wrap:wrap;font-size:12px">
          <label><input type="checkbox" id="stGrid2x2"> 2x2 U1-U4 Grid</label>
          <label><input type="checkbox" id="stAdetailer"> ADetailer Face</label>
          <label><input type="checkbox" id="stTile"> Seamless Tile</label>
          <label><input type="checkbox" id="stRembg"> Remove BG</label>
        </div>
        <div class="uxRow" style="gap:6px">
          <select id="stControlNet" class="uxInput"><option value="none">ControlNet: Off</option><option value="pose">Pose</option><option value="depth">Depth</option><option value="canny">Canny</option></select>
          <input id="stPalette" class="uxInput" placeholder="Brand hexes (#0ea5e9, #111827)">
        </div>
        <div class="uxRow" style="gap:6px">
          <button type="button" class="opt uxInlineBtn" id="stMaskBtn">Mask / Inpaint Canvas</button>
          <button type="button" class="opt uxInlineBtn" id="stVideoBtn">Img2Video (Wan/SVD)</button>
        </div>
      </div>
    </details>`;
}

export function readStudioState(root) {
  const aspectBtn = root.querySelector("[data-st-aspect].active");
  const paletteRaw = root.querySelector("#stPalette")?.value || "";
  return {
    negativePrompt: root.querySelector("#stNeg")?.value || "",
    seed: Number(root.querySelector("#stSeed")?.value ?? -1),
    cfgScale: Number(root.querySelector("#stCfg")?.value ?? 7),
    denoisingStrength: Number(root.querySelector("#stDenoise")?.value ?? 0.75),
    aspectRatio: aspectBtn?.getAttribute("data-st-aspect") || "1:1",
    grid2x2: Boolean(root.querySelector("#stGrid2x2")?.checked),
    adetailer: Boolean(root.querySelector("#stAdetailer")?.checked),
    seamlessTile: Boolean(root.querySelector("#stTile")?.checked),
    removeBg: Boolean(root.querySelector("#stRembg")?.checked),
    controlNet: root.querySelector("#stControlNet")?.value || "none",
    brandPalette: paletteRaw.split(/[,\s]+/).filter((h) => /^#[0-9a-f]{3,8}$/i.test(h)),
  };
}

export function openInpaintMaskSheet(onSaveMask) {
  const body = openSheet(
    `<h3>Mask & Inpaint Canvas</h3>` +
      `<p class="hint">Paint regions to regenerate or erase.</p>` +
      `<canvas id="maskCanvas" width="320" height="320" style="width:100%;max-width:320px;border:1px solid rgba(125,145,235,.4);border-radius:8px;background:#111;touch-action:none"></canvas>` +
      `<div class="uxRow" style="gap:8px;margin-top:8px"><button type="button" class="opt uxInlineBtn" id="maskClear">Clear</button><button type="button" class="opt uxInlineBtn" id="maskSave">Use Mask</button></div>` +
      closeButtonHtml(),
  );
  const canvas = body.querySelector("#maskCanvas");
  const ctx = canvas?.getContext("2d");
  let drawing = false;
  if (ctx) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
  }
  const pt = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) * canvas.width) / r.width, ((e.clientY - r.top) * canvas.height) / r.height];
  };
  canvas?.addEventListener("pointerdown", (e) => {
    drawing = true;
    const [x, y] = pt(e);
    ctx?.beginPath();
    ctx?.moveTo(x, y);
  });
  canvas?.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const [x, y] = pt(e);
    ctx?.lineTo(x, y);
    ctx?.stroke();
  });
  window.addEventListener("pointerup", () => (drawing = false), { once: false });
  body.querySelector("#maskClear")?.addEventListener("click", () => ctx?.clearRect(0, 0, canvas.width, canvas.height));
  body.querySelector("#maskSave")?.addEventListener("click", () => {
    onSaveMask?.(canvas.toDataURL("image/png"));
    closeSheet();
  });
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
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
