/** Live Sketch-to-Image + Infinite Layer Canvas + Creative Upscale & Civitai Browser sheets. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function openLiveSketchLayerCanvas({ onSketchFrame } = {}) {
  const layers = [{ id: "L1", name: "Base Layer", visible: true }];
  const body = openSheet(
    `<h3>Live Sketch & Layer Canvas</h3>` +
      `<div class="uxRow" style="gap:6px;margin-bottom:6px"><button type="button" class="opt uxInlineBtn" id="lcAddLayer">+ Layer</button><span id="lcZoomVal" class="hint">100%</span><input id="lcZoom" type="range" min="50" max="200" value="100"></div>` +
      `<canvas id="lcCanvas" width="320" height="320" style="width:100%;max-width:320px;border:1px solid rgba(56,189,248,.4);border-radius:8px;background:#0f172a;touch-action:none"></canvas>` +
      `<div id="lcLayers" class="setGuide" style="margin-top:6px">Layer 1: Base</div>` +
      closeButtonHtml(),
  );
  const canvas = body.querySelector("#lcCanvas");
  const ctx = canvas?.getContext("2d");
  if (ctx) {
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
  }
  let drawing = false;
  let timer = 0;
  const emitFrame = () => {
    clearTimeout(timer);
    timer = setTimeout(() => onSketchFrame?.(canvas.toDataURL("image/png")), 180);
  };
  canvas?.addEventListener("pointerdown", (e) => {
    drawing = true;
    const r = canvas.getBoundingClientRect();
    ctx?.beginPath();
    ctx?.moveTo(((e.clientX - r.left) * canvas.width) / r.width, ((e.clientY - r.top) * canvas.height) / r.height);
  });
  canvas?.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const r = canvas.getBoundingClientRect();
    ctx?.lineTo(((e.clientX - r.left) * canvas.width) / r.width, ((e.clientY - r.top) * canvas.height) / r.height);
    ctx?.stroke();
    emitFrame();
  });
  window.addEventListener("pointerup", () => (drawing = false));
  body.querySelector("#lcZoom")?.addEventListener("input", (e) => {
    const z = Number(e.target.value);
    const lbl = body.querySelector("#lcZoomVal");
    if (lbl) lbl.textContent = `${z}%`;
    if (canvas) canvas.style.transform = `scale(${z / 100})`;
  });
  body.querySelector("#lcAddLayer")?.addEventListener("click", () => {
    layers.push({ id: `L${layers.length + 1}`, name: `Layer ${layers.length + 1}`, visible: true });
    const list = body.querySelector("#lcLayers");
    if (list) list.innerHTML = layers.map((l) => `<div>• ${esc(l.name)}</div>`).join("");
  });
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
}

export function showCreativeUpscaleSheet(imageId, { onRun } = {}) {
  const body = openSheet(
    `<h3>Creative Detail Upscaler</h3>` +
      `<label>Creativity <input id="cuCreat" type="range" min="10" max="85" value="35"></label>` +
      `<label>HDR <input id="cuHdr" type="range" min="0" max="100" value="25"></label>` +
      `<label>Resemblance <input id="cuRes" type="range" min="20" max="100" value="75"></label>` +
      `<button type="button" class="opt" id="cuGo" style="margin-top:8px">Upscale</button>` +
      closeButtonHtml(),
  );
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelector("#cuGo")?.addEventListener("click", () => {
    onRun?.({
      imageId,
      creativity: Number(body.querySelector("#cuCreat")?.value || 35) / 100,
      hdr: Number(body.querySelector("#cuHdr")?.value || 25) / 100,
      resemblance: Number(body.querySelector("#cuRes")?.value || 75) / 100,
    });
    closeSheet();
  });
}
