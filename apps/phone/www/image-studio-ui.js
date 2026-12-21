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
      <summary>Studio Controls (Seed, Style, Palette, LoRA, Pro Tools)</summary>
      <div class="studioGrid">
        <input id="stNeg" class="uxInput" placeholder="Negative prompt (e.g. blurry, extra fingers)">
        <div class="uxRow" style="gap:6px">
          <input id="stSeed" class="uxInput" type="number" placeholder="Seed (-1 random)" value="-1">
          <label class="uxRow" style="gap:4px;font-size:12px"><input id="stLockSeed" type="checkbox"> Lock seed</label>
        </div>
        <div class="uxRow" style="gap:6px">
          <select id="stStyle" class="uxInput" aria-label="Style preset">
            <option value="">Style: None</option>
            <option value="photorealistic">Photorealistic</option>
            <option value="cinematic">Cinematic</option>
            <option value="anime">Anime</option>
            <option value="ui-mockup">UI Mockup</option>
            <option value="3d-render">3D Render</option>
            <option value="line-art">Line Art</option>
            <option value="logo-vector">Logo Vector</option>
          </select>
          <button type="button" id="stEnhanceBtn" class="imgBtn">✨ Enhance</button>
        </div>
        <div class="uxRow" style="gap:6px">
          <input id="stPalette" class="uxInput" placeholder="Brand colours (e.g. #00d2ff,#111827)">
          <label class="uxRow" style="gap:4px;font-size:12px"><input id="stTile" type="checkbox"> Seamless tile</label>
        </div>
        <input id="stLora" class="uxInput" placeholder="LoRA tag (e.g. <lora:detail:0.8>)">
        <div class="uxRow" style="gap:6px">
          <select id="stSampler" class="uxInput" aria-label="Sampler">
            <option value="">Sampler: Default</option>
            <option value="euler">Euler</option>
            <option value="euler_ancestral">Euler a</option>
            <option value="dpmpp_2m">DPM++ 2M</option>
            <option value="dpmpp_2m_sde">DPM++ 2M SDE</option>
          </select>
          <select id="stScheduler" class="uxInput" aria-label="Scheduler">
            <option value="">Scheduler: Default</option>
            <option value="normal">Normal</option>
            <option value="karras">Karras</option>
            <option value="exponential">Exponential</option>
          </select>
          <input id="stCfg" class="uxInput" type="number" step="0.5" min="1" max="20" placeholder="CFG (7)" style="max-width:90px">
        </div>
        <div class="uxRow" style="gap:6px">
          <select id="stControlNet" class="uxInput" aria-label="ControlNet">
            <option value="none">ControlNet: Off</option>
            <option value="pose">ControlNet: Pose</option>
            <option value="depth">ControlNet: Depth</option>
            <option value="canny">ControlNet: Canny Edge</option>
          </select>
          <label class="uxRow" style="gap:4px;font-size:12px"><input id="stAdetailer" type="checkbox"> Face Detailer (ADetailer)</label>
        </div>
        <div class="uxRow" style="gap:6px">
          <input id="stCref" class="uxInput" placeholder="Character / Face ID reference URL (--cref)">
          <input id="stOutpaint" class="uxInput" type="number" min="0" max="512" step="64" placeholder="Outpaint px" style="max-width:110px">
        </div>
        <div class="uxRow" style="gap:6px;align-items:center">
          <label class="uxRow" style="gap:6px;font-size:12px;flex:1">Style strength (FLUX Redux / IP-Adapter): <input id="stStyleStrength" type="range" min="0" max="1" step="0.05" value="0.6" style="flex:1"><span id="stStyleStrengthVal">0.60</span></label>
          <button type="button" id="stPreviewPromptBtn" class="imgBtn">Preview Prompt</button>
        </div>
        <div id="stPromptPreview" class="hint" style="font-family:monospace;font-size:11px;white-space:pre-wrap"></div>
        <div class="uxRow" style="gap:6px;flex-wrap:wrap">
          <button type="button" id="stCanvasBtn" class="imgBtn">🎨 Sketch / Mask</button>
          <button type="button" id="stUpscaleBtn" class="imgBtn">🔍 Creative Upscale</button>
          <button type="button" id="stComfyImportBtn" class="imgBtn">📥 Import ComfyUI</button>
          <button type="button" id="stCivitaiBtn" class="imgBtn">🔎 Civitai</button>
        </div>
      </div>
    </details>`;
}

/** The seed and negative prompt the drawer holds, as request fields for image_generate. */
export function readStudioRequest(root) {
  const base = studioRequestFields(root.querySelector("#stSeed")?.value, root.querySelector("#stNeg")?.value);
  const controlNet = root.querySelector("#stControlNet")?.value || "none";
  const adetailer = Boolean(root.querySelector("#stAdetailer")?.checked);
  const crefUrl = root.querySelector("#stCref")?.value?.trim() || "";
  const outpaintPx = Number(root.querySelector("#stOutpaint")?.value || 0);
  const styleStrengthEl = root.querySelector("#stStyleStrength");
  const styleStrength = styleStrengthEl ? Number(styleStrengthEl.value) : null;
  return {
    ...base,
    ...(controlNet !== "none" ? { controlNet } : {}),
    ...(adetailer ? { adetailer: true } : {}),
    ...(crefUrl ? { crefUrl } : {}),
    ...(Number.isFinite(styleStrength) && styleStrength !== null ? { styleStrength } : {}),
    ...(outpaintPx > 0 ? { outpaint: { top: outpaintPx, bottom: outpaintPx, left: outpaintPx, right: outpaintPx } } : {}),
  };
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
      (metaRows ? `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin-top:6px;font-size:12px">${metaRows}</div>` : "") +
      closeButtonHtml(),
  );
  body.querySelector("#splitSlider")?.addEventListener("input", (e) => {
    const pct = 100 - Number(e.target.value);
    const img = body.querySelector("#splitBefore");
    if (img) img.style.clipPath = `inset(0 ${pct}% 0 0)`;
  });
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
}
