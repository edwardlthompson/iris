/** Live Sketch-to-Image + Layer Canvas (with brush, color, eraser, undo, cleanup) + Creative Upscale sheet (E-016, E-029). */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function openLiveSketchLayerCanvas({ onSketchFrame, onGenerate } = {}) {
  const layers = [{ id: "L1", name: "Base Layer", visible: true }];
  const undoStack = [];
  const body = openSheet(
    `<h3>🎨 Live Sketch &amp; Layer Canvas</h3>` +
      `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:6px">` +
      `<button type="button" class="opt uxInlineBtn" id="lcAddLayer">+ Layer</button>` +
      `<button type="button" class="opt uxInlineBtn" id="lcUndo">↩ Undo</button>` +
      `<button type="button" class="opt uxInlineBtn" id="lcErase">Eraser</button>` +
      `<input id="lcColor" type="color" value="#38bdf8" title="Brush color">` +
      `<input id="lcSize" type="range" min="2" max="32" value="6" title="Brush size" style="width:72px">` +
      `<span id="lcZoomVal" class="hint">100%</span><input id="lcZoom" type="range" min="50" max="200" value="100" style="width:72px"></div>` +
      `<canvas id="lcCanvas" width="320" height="320" style="width:100%;max-width:320px;border:1px solid rgba(56,189,248,.4);border-radius:8px;background:#0f172a;touch-action:none"></canvas>` +
      `<div id="lcLayers" style="border:1px solid var(--border,#334);border-radius:8px;padding:6px 8px;margin-top:6px">• Layer 1: Base</div>` +
      `<input id="lcPrompt" class="uxInput" placeholder="Sketch prompt (optional)…" style="display:block;width:100%;box-sizing:border-box;margin:6px 0">` +
      `<div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="opt" id="lcUseBtn">Use Sketch / Mask</button>${closeButtonHtml()}</div>`,
  );
  const canvas = body.querySelector("#lcCanvas");
  const ctx = canvas?.getContext("2d");
  let brushColor = "#38bdf8";
  let erasing = false;
  if (ctx) {
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
  }
  let drawing = false;
  let timer = 0;
  const emitFrame = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!canvas) return;
      onSketchFrame?.(canvas.toDataURL("image/png"));
    }, 180);
  };
  const onPointerUp = () => {
    drawing = false;
  };
  window.addEventListener("pointerup", onPointerUp);
  const cleanup = () => {
    clearTimeout(timer);
    window.removeEventListener("pointerup", onPointerUp);
    closeSheet();
  };
  canvas?.addEventListener("pointerdown", (e) => {
    if (ctx && canvas) {
      undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (undoStack.length > 20) undoStack.shift();
      ctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
      ctx.strokeStyle = brushColor;
    }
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
  body.querySelector("#lcColor")?.addEventListener("input", (e) => {
    brushColor = e.target.value;
    erasing = false;
  });
  body.querySelector("#lcSize")?.addEventListener("input", (e) => {
    if (ctx) ctx.lineWidth = Number(e.target.value) || 6;
  });
  body.querySelector("#lcErase")?.addEventListener("click", (e) => {
    erasing = !erasing;
    e.currentTarget.classList.toggle("on", erasing);
  });
  body.querySelector("#lcUndo")?.addEventListener("click", () => {
    const snap = undoStack.pop();
    if (snap && ctx) ctx.putImageData(snap, 0, 0);
  });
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
  body.querySelector("#lcUseBtn")?.addEventListener("click", () => {
    const dataUrl = canvas?.toDataURL("image/png") || "";
    const prompt = body.querySelector("#lcPrompt")?.value?.trim() || "";
    onSketchFrame?.(dataUrl);
    onGenerate?.(prompt, dataUrl);
    cleanup();
  });
  body.querySelector("[data-close]")?.addEventListener("click", cleanup);
}

export function showCreativeUpscaleSheet(imageId, { onRun } = {}) {
  const body = openSheet(
    `<h3>✨ Creative Detail Upscaler</h3>` +
      `<label style="display:block;margin:6px 0">Creativity <input id="cuCreat" type="range" min="10" max="85" value="35"></label>` +
      `<label style="display:block;margin:6px 0">HDR <input id="cuHdr" type="range" min="0" max="100" value="25"></label>` +
      `<label style="display:block;margin:6px 0">Resemblance <input id="cuRes" type="range" min="20" max="100" value="75"></label>` +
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
