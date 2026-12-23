// The Images tab: prompt, engine picker, progress, gallery and receipts. Rules live in images-tab-model.js.
import {
  canGenerate,
  canRunRecipe,
  emptyStateText,
  comfyHealthLine,
  engineChoices,
  errorLine,
  measurePlanText,
  modeBadge,
  phoneStepOps,
  progressDetail,
  progressPercent,
  receiptLines,
  RECIPE_STEP_LIMIT,
  batchCountFromInput,
  isGenerateShortcut,
  isReferenceFile,
  referenceRequest,
  recipeChoices,
  styleAvailable,
  usesStrength,
  recipeDoneNote,
  recipeProblem,
  recipeStepNote,
  renderedSizeNote,
  requestedSize,
  sizeChoiceFor,
  stepLabel,
  stepName,
  ASPECT_CHOICES,
  qualityFromControl,
  qualityOptionsHtml,
  SIZE_MAX,
  SIZE_MIN,
  SIZE_STEP,
} from "./images-tab-model.js";
import { engineStatusText, folderText, modelRowView, TEST_PROMPT } from "./images-models-model.js";
import {
  base64FromDataUrl,
  bulkSavable,
  bulkDeleteHtml,
  neighbourWithPicture,
  filterReceipts,
  galleryFileName,
  galleryMenuHtml,
  gridActionsHtml,
  referenceFromReceipt,
  upscaleRequest,
  varyRequest,
} from "./images-gallery-menu.js";
import { saveGalleryImage } from "./images-save.js";
import {
  EXAMPLE_PROMPTS,
  addPromptHistory,
  improvePrompt,
  loadPromptHistory,
  savePromptHistory,
} from "./images-prompt-tools.js";
import { openImagePreview } from "./image-preview.js";
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { readStudioRequest, showSplitCompareSheet, studioDrawerHtml } from "./image-studio-ui.js";
import { openLiveSketchLayerCanvas, showCreativeUpscaleSheet } from "./image-studio-canvas.js";

function imageMime(b64) {
  if (typeof b64 === "string") {
    if (b64.startsWith("UklGR")) return { mime: "image/webp", ext: "webp" };
    if (b64.startsWith("/9j/")) return { mime: "image/jpeg", ext: "jpg" };
  }
  return { mime: "image/png", ext: "png" };
}

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

const SIZES = [
  ["1024x1024", "Square"],
  ["1536x1024", "Wide"],
  ["1024x1536", "Tall"],
  ["custom", "Custom…"],
];

/** Binds the tab. send(msg) goes to the host; the returned handle() takes the host's image_* replies. */
export function bindImagesTab({ root, send, threadId }) {
  // Hide broken model sample images via a capturing error listener for strict CSP (X-020, D-016).
  root?.addEventListener(
    "error",
    (ev) => {
      const target = ev.target;
      if (target && target.tagName === "IMG" && target.dataset?.sampleImg === "1") {
        target.style.display = "none";
      }
    },
    true,
  );
  let state = null;
  let busy = false;
  let progress = null;
  let progressSince = null;
  let promptHistory = loadPromptHistory(globalThis.localStorage);
  /** Fills the Recent and Examples selects. Each starts on its placeholder, so picking a prompt is one tap. */
  function renderPromptTools() {
    $("imgHistory").innerHTML = `<option value="">Recent prompts</option>${promptHistory
      .map((p) => `<option value="${esc(p)}">${esc(p.length > 48 ? `${p.slice(0, 48)}…` : p)}</option>`)
      .join("")}`;
    $("imgExamples").innerHTML = `<option value="">Examples</option>${EXAMPLE_PROMPTS.map(
      (p) => `<option value="${esc(p)}">${esc(p.length > 48 ? `${p.slice(0, 48)}…` : p)}</option>`,
    ).join("")}`;
  }
  let note = "";
  let error = "";
  let receipts = [];
  let favsOnly = false;
  let favSet = new Set();
  try { favSet = new Set(JSON.parse(localStorage.getItem("iris.imgFavs") || "[]")); } catch { favSet = new Set(); }
  const pictures = new Map();
  /** image id → reason string for images whose load failed on the host (so the user can retry). */
  const failed = new Map();
  const retriedOnce = new Set();
  let recipes = [];
  // The recipe the builder sheet is drawing. Null until "New recipe" is tapped.
  let draft = null;
  // The Models sheet's last host reply, and a note about the last install or folder change.
  let models = null;
  let modelNote = "";
  /** When Save needs bytes that are not loaded yet, finish after the next image_data for this id. */
  let pendingSaveId = null;
  let menuOpened = false;
  // Gallery search, and multi-select for bulk download. Selection only changes on tap while selecting.
  let galleryQuery = "";
  /** The size the latest run asked for, to compare with the size the host rendered. */
  let lastAsked = null;
  let selecting = false;
  const selected = new Set();
  // The gallery as it is drawn now (after search), so a flip and Delete all act on what the person sees.
  let lastShown = [];
  /** The reference picture for img2img: the host's stored id and a name to show. Null when no reference is set. */
  let mediaMode = "photo"; // "photo" | "video"
  let reference = null;
  let referenceNote = "";

  root.innerHTML = `
    <div class="imgWrap">
      <header class="imgHead">
        <div class="imgTitle"><b>Media</b><span id="imgBadge" class="imgBadge" hidden></span><button type="button" id="imgComfyDotBtn" class="imgBtn imgGhost" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;font-size:12px;margin-left:8px" title="ComfyUI status" aria-label="ComfyUI status"><span id="imgComfyDot" style="width:9px;height:9px;border-radius:50%;background:#ef4444;display:inline-block" aria-hidden="true"></span><span id="imgComfyLabel">ComfyUI</span></button></div>
        <div class="seg" style="flex:0 0 auto" role="tablist" aria-label="Media mode">
          <button type="button" id="mediaModePhoto" class="on" role="tab" aria-selected="true">📷 Photo</button>
          <button type="button" id="mediaModeVideo" role="tab" aria-selected="false">🎬 Video</button>
        </div>
        <div class="imgHeadActions">
          <button type="button" id="imgSetupLocal" class="imgBtn imgGhost">Setup Local</button>
          <button type="button" id="imgSettings" class="imgBtn imgGhost">Settings</button>
        </div>
      </header>
      <p id="imgEmpty" class="imgEmpty"></p>
      <section class="imgCard" aria-label="Prompt">
        <textarea id="imgPrompt" rows="3" placeholder="Describe the image" aria-label="Prompt"></textarea>
        <div class="imgTools">
          <select id="imgHistory" aria-label="Recent prompts"></select>
          <select id="imgExamples" aria-label="Example prompts"></select>
          <button type="button" id="imgImprove" class="imgBtn imgGhost">Improve prompt</button>
        </div>
      </section>
      <section class="imgCard" aria-label="Generate">
        <label class="imgField imgWide"><span class="imgLabel">Engine</span>
          <select id="imgEngine"></select></label>
        <div class="imgFields">
          <label class="imgField"><span class="imgLabel">Size</span>
            <select id="imgSize">${SIZES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
          <label class="imgField"><span class="imgLabel">Images</span>
            <select id="imgCount" aria-label="Images per run">${[1, 2, 3, 4].map((n) => `<option value="${n}">${n} ${n === 1 ? "image" : "images"}</option>`).join("")}</select></label>
          <label class="imgField"><span class="imgLabel">Steps</span>
            <input id="imgSteps" type="number" min="1" max="150" inputmode="numeric" placeholder="Default" aria-label="Steps" /></label>
        </div>
        <div class="imgFields" id="imgCustomRow" hidden>
          <input id="imgCustomW" type="number" min="${SIZE_MIN}" max="${SIZE_MAX}" step="${SIZE_STEP}" inputmode="numeric" placeholder="Width" aria-label="Custom width" />
          <input id="imgCustomH" type="number" min="${SIZE_MIN}" max="${SIZE_MAX}" step="${SIZE_STEP}" inputmode="numeric" placeholder="Height" aria-label="Custom height" />
          <select id="imgAspect" aria-label="Aspect">${ASPECT_CHOICES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
        </div>
        <p id="imgSizeRule" class="imgEmpty imgWide" hidden>An aspect other than Size as chosen wins over the size: it keeps the longer side.</p>
        <div class="imgFields" id="mediaVideoRow" hidden>
          <label class="imgField"><span class="imgLabel">Duration</span>
            <select id="vidDuration"><option value="4">4s</option><option value="6">6s</option><option value="10">10s</option></select></label>
          <label class="imgField"><span class="imgLabel">FPS</span>
            <select id="vidFps"><option value="24">24 fps</option><option value="30">30 fps</option></select></label>
          <label class="imgField"><span class="imgLabel">Motion</span>
            <select id="vidMotion"><option value="medium">Medium</option><option value="high">High</option><option value="subtle">Subtle</option></select></label>
        </div>
        <button type="button" id="imgGo" class="imgBtn imgPrimary imgWide">Generate</button>
      </section>
      <details class="imgCard imgMore" id="imgMore">
        <summary>Reference picture, recipes and Studio</summary>
        <div class="imgRow">
          <label class="imgBtn imgGhost" for="imgRefFile">Reference picture</label>
          <input id="imgRefFile" type="file" accept="image/png,image/jpeg" hidden />
          <span id="imgRefName" class="imgNote"></span>
          <select id="imgRefMode" aria-label="How to use the reference picture"><option value="img2img">Change it</option><option value="style">Match its style</option></select>
          <label class="imgNote" id="imgRefStrengthLabel" for="imgRefStrength">Change</label>
          <input id="imgRefStrength" type="range" min="0.05" max="1" step="0.05" value="0.6" aria-label="How much to change the reference" />
          <button type="button" id="imgRefClear" class="imgBtn imgGhost" hidden>Remove</button>
        </div>
        <p id="imgRefNote" class="imgNote" role="status"></p>
        <div class="imgRow">
          <select id="imgRecipe" aria-label="Recipe"></select>
          <button type="button" id="imgRecipeGo" class="imgBtn">Run recipe</button>
          <button type="button" id="imgRecipes" class="imgBtn imgGhost">Recipes</button>
        </div>
        ${studioDrawerHtml()}
      </details>
      <div id="imgRun" class="imgRun" hidden><div class="imgBar"><i id="imgFill"></i></div>
        <button type="button" id="imgStop" class="imgBtn">Stop</button></div>
      <p id="imgEta" class="imgNote"></p>
      <p id="imgHealth" class="imgNote"></p>
      <p id="imgWhy" class="imgNote"></p><p id="imgErr" class="imgErr" role="alert"></p>
      <div class="imgGalleryBar">
        <input id="imgGallerySearch" type="search" placeholder="Search prompts, models, engines" aria-label="Search gallery prompts" />
        <button type="button" id="imgFavFilter" class="imgBtn" aria-pressed="false" title="Show favourites only">⭐ Favs</button>
        <button type="button" id="imgGallerySelect" class="imgBtn">Select</button>
      </div>
      <div class="imgRow" style="gap:6px;margin:4px 0">
        <input id="imgQuickRefine" class="uxInput" placeholder="Conversational edit on latest image (e.g. make the jacket red)…" aria-label="Conversational edit" />
        <button type="button" id="imgQuickRefineGo" class="imgBtn">Refine</button>
      </div>
      <div id="imgGallerySelectBar" class="imgGalleryBar" hidden>
        <button type="button" id="imgGalleryAll" class="imgBtn">Select all shown</button>
        <button type="button" id="imgGalleryDelete" class="imgBtn">Delete selected (0)</button>
        <button type="button" id="imgGalleryDeleteAll" class="imgBtn">Delete all shown</button>
        <button type="button" id="imgGalleryDownload" class="imgBtn imgPrimary">Download (0)</button>
        <button type="button" id="imgGalleryDone" class="imgBtn">Done</button>
      </div>
      <div id="imgGallery" class="imgGallery"></div>
    </div>`;
  const $ = (id) => root.querySelector(`#${id}`);
  /** Shows the custom width and height only for "Custom…", and the rule line only when an aspect is set. */
  function syncCustomRow() {
    const custom = $("imgSize").value === "custom";
    $("imgCustomRow").hidden = !custom;
    $("imgSizeRule").hidden = !$("imgAspect").value;
  }
  /** The width and height the Generate button asks for, from the Size select, the custom fields and the aspect. */
  function currentRequestedSize() {
    return requestedSize({
      size: $("imgSize").value,
      customWidth: $("imgCustomW").value,
      customHeight: $("imgCustomH").value,
      aspect: $("imgAspect").value,
    });
  }

  function paint() {
    $("imgRefName").textContent = reference ? `Reference: ${reference.name}` : "No reference picture";
    $("imgRefClear").hidden = !reference;
    $("imgRefNote").textContent = referenceNote;
    // Match its style needs a healthy engine with the style files. Without one the choice is greyed out, and a
    // style choice already made falls back to Change it.
    const styleOption = $("imgRefMode").querySelector('option[value="style"]');
    styleOption.disabled = !styleAvailable(state);
    if (styleOption.disabled && $("imgRefMode").value === "style") $("imgRefMode").value = "img2img";
    // A style pass matches the picture's look and takes no strength, so the strength control is hidden for it.
    const strengthShown = usesStrength($("imgRefMode").value);
    $("imgRefStrengthLabel").hidden = !strengthShown;
    $("imgRefStrength").hidden = !strengthShown;
    const badge = modeBadge(state);
    $("imgBadge").hidden = !badge;
    $("imgBadge").textContent = badge || "";
    $("imgEmpty").textContent = emptyStateText(state);
    const keep = $("imgEngine").value || "auto";
    $("imgEngine").innerHTML = engineChoices(state, receipts)
      .map((c) => `<option value="${esc(c.id)}">${esc(c.label)} — ${esc(c.detail)}</option>`)
      .join("");
    $("imgEngine").value = keep;
    $("imgGo").disabled = !canGenerate(state, $("imgPrompt").value, busy);
    const pickedRecipe = $("imgRecipe").value;
    $("imgRecipe").innerHTML = recipes.length
      ? recipeChoices(recipes)
          .map((c) => `<option value="${esc(c.id)}">${esc(c.label)}</option>`)
          .join("")
      : `<option value="">No recipes yet</option>`;
    $("imgRecipe").value = recipes.some((r) => r.id === pickedRecipe) ? pickedRecipe : (recipes[0]?.id ?? "");
    $("imgRecipeGo").disabled = !canRunRecipe($("imgRecipe").value, $("imgPrompt").value, busy, state);
    $("imgRun").hidden = !busy;
    $("imgFill").style.width = `${progressPercent(progress)}%`;
    $("imgEta").textContent = progressDetail(progress, progressSince, Date.now());
    $("imgHealth").textContent = comfyHealthLine(state, receipts);
    const comfyUp = Boolean(
      state?.engines?.some(
        (e) => e.id === "comfyui" && (e.healthy === true || (e.health && e.health !== "down")),
      ),
    );
    const comfyDot = $("imgComfyDot");
    const comfyLabel = $("imgComfyLabel");
    const comfyBtn = $("imgComfyDotBtn");
    if (comfyDot) comfyDot.style.background = comfyUp ? "#22c55e" : "#ef4444";
    if (comfyLabel) comfyLabel.textContent = comfyUp ? "ComfyUI" : "ComfyUI · Reconnect";
    if (comfyBtn) comfyBtn.title = comfyUp ? "ComfyUI connected (:8188)" : "ComfyUI disconnected — click to reconnect";
    $("imgWhy").textContent = note;
    $("imgErr").textContent = error;
    const baseShown = filterReceipts(receipts, galleryQuery);
    const shown = favsOnly ? baseShown.filter((r) => favSet.has(r.id)) : baseShown;
    lastShown = shown;
    $("imgGalleryDelete").textContent = `Delete selected (${selected.size})`;
    $("imgGallerySelect").textContent = selecting ? "Cancel selection" : "Select";
    $("imgGallerySelectBar").hidden = !selecting;
    $("imgGalleryDownload").textContent = `Download (${bulkSavable(receipts, selected).savable.length})`;
    $("imgGallery").innerHTML = shown.length || !galleryQuery
      ? shown
          .map((r) => {
            const src = pictures.get(r.id);
            const pick = selecting && selected.has(r.id) ? " imgSelected" : "";
            const failReason = failed.get(r.id);
            return src
              ? `<button type="button" class="imgThumb${pick}" data-id="${esc(r.id)}"><img alt="${esc(r.prompt)}" src="${src}" /></button>`
              : `<button type="button" class="imgThumb${pick}" data-id="${esc(r.id)}" data-load="1">${failReason ? esc(failReason) : "Load image"}</button>`;
          })
          .join("")
      : `<p class="imgNote">No images match "${esc(galleryQuery)}".</p>`;
  }

  $("imgGallerySearch").addEventListener("input", (ev) => {
    galleryQuery = ev.target.value;
    paint();
  });
  $("imgGallerySelect").addEventListener("click", () => {
    selecting = !selecting;
    if (!selecting) selected.clear();
    paint();
  });
  $("imgGalleryAll").addEventListener("click", () => {
    for (const r of filterReceipts(receipts, galleryQuery)) selected.add(r.id);
    paint();
  });
  $("imgGalleryDone").addEventListener("click", () => {
    selecting = false;
    selected.clear();
    paint();
  });
  $("imgGalleryDelete").addEventListener("click", () => confirmBulkDelete([...selected]));
  $("imgGalleryDeleteAll").addEventListener("click", () =>
    confirmBulkDelete(filterReceipts(receipts, galleryQuery).map((r) => r.id)),
  );
  /** Asks once, then removes each id on the host. Nothing is removed until the sheet's Delete button is tapped. */
  function confirmBulkDelete(ids) {
    if (!ids.length) {
      note = "Select at least one image to delete.";
      return paint();
    }
    openSheet(bulkDeleteHtml(ids.length, esc, closeButtonHtml()), { key: "img-bulk-delete" });
    document.querySelector("#sheet [data-bulk-delete]")?.addEventListener("click", () => {
      closeSheet();
      for (const id of ids) send({ type: "image_delete", id });
      selecting = false;
      selected.clear();
      note = `Deleting ${ids.length} image${ids.length === 1 ? "" : "s"}…`;
      paint();
    });
  }

  /** Opens a loaded image full screen. Arrows and swipes step to the previous or next loaded image, in the order shown. */
  function openReceiptPreview(r) {
    const src = pictures.get(r.id);
    if (!src) return;
    openImagePreview({
      src,
      alt: r.prompt,
      caption: r.contentMode === "unrestricted" ? `${r.prompt} (Encrypted · Private)` : r.prompt,
      onSave: () => saveReceiptImage(r),
      onEditPrompt: () => loadPromptFromReceipt(r),
      onReceipt: () => openReceiptSheet(r),
      onStep: (dir) => {
        const at = neighbourWithPicture(lastShown, lastShown.findIndex((x) => x.id === r.id), dir, (x) => pictures.has(x.id));
        if (at < 0) return false;
        openReceiptPreview(lastShown[at]);
        return true;
      },
    });
  }

  /** Saves each selected image in turn. Stops if the user cancels a save dialog. Unloaded images are requested, so a second tap saves them. */
  $("imgGalleryDownload").addEventListener("click", async () => {
    const { savable } = bulkSavable(receipts, selected);
    if (!savable.length) {
      note = "Select at least one image that can be saved.";
      return paint();
    }
    let saved = 0;
    let notLoaded = 0;
    let cancelled = false;
    for (const r of savable) {
      const base64 = base64FromDataUrl(pictures.get(r.id));
      if (!base64) {
        notLoaded++;
        send({ type: "image_get", id: r.id });
        continue;
      }
      const result = await saveGalleryImage({ filename: galleryFileName(r), base64 }, window, {
        onHostSave: (doc) => send({ type: "document_save_desktop", ...doc }),
      });
      if (result === "saved" || result === "downloaded") saved++;
      else {
        cancelled = true;
        break;
      }
    }
    const parts = [cancelled ? `Save cancelled after ${saved} of ${savable.length}.` : `Saved ${saved} of ${savable.length}.`];
    if (notLoaded) parts.push(`${notLoaded} still loading; tap Download again to save them.`);
    note = parts.join(" ");
    paint();
  });

  let setupModal = null;
  function openProgressDialog(title, initialStep, stopType = null) {
    document.getElementById("irisSetupModal")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "irisSetupModal";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.style.cssText =
      "position:fixed;inset:0;z-index:9600;background:rgba(6,9,15,0.85);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";
    wrap.innerHTML = `<div style="width:min(480px,100%);background:var(--panel,#161b26);color:var(--text,#e6edf3);border:1px solid var(--border,rgba(255,255,255,0.16));border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:10px;box-shadow:0 16px 48px rgba(0,0,0,0.6);">
      <h3 style="margin:0;font-size:16px;">${esc(title)}</h3>
      <div id="setupStep" style="font-size:13px;opacity:0.9;">${esc(initialStep)}</div>
      <div class="imgBar" style="height:10px;"><i id="setupFill" style="width:6%;transition:width .25s ease;"></i></div>
      <pre id="setupLog" style="margin:0;max-height:160px;overflow-y:auto;font-size:11px;line-height:1.4;background:rgba(0,0,0,0.3);padding:8px;border-radius:8px;white-space:pre-wrap;word-break:break-word;">${esc(initialStep)}</pre>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        ${stopType ? `<button type="button" class="imgBtn" id="setupStop">Stop</button>` : ""}
        <button type="button" class="imgBtn imgPrimary" id="setupDone">Close</button>
      </div>
    </div>`;
    document.body.appendChild(wrap);
    const stepEl = wrap.querySelector("#setupStep");
    const fillEl = wrap.querySelector("#setupFill");
    const logEl = wrap.querySelector("#setupLog");
    wrap.querySelector("#setupDone")?.addEventListener("click", () => {
      wrap.remove();
      setupModal = null;
    });
    wrap.querySelector("#setupStop")?.addEventListener("click", () => {
      if (stopType) send({ type: stopType });
    });
    setupModal = {
      update(step, pct, logLine) {
        if (stepEl) stepEl.textContent = step;
        if (fillEl) fillEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        if (logEl && logLine) {
          logEl.textContent += `\n${logLine}`;
          logEl.scrollTop = logEl.scrollHeight;
        }
      },
    };
  }

  $("imgSetupLocal")?.addEventListener("click", () => {
    openProgressDialog("Local Image Engine Setup", "Starting automated ComfyUI setup…");
    send({ type: "image_setup_local" });
  });

  $("imgComfyDotBtn")?.addEventListener("click", () => {
    const lbl = $("imgComfyLabel");
    if (lbl) lbl.textContent = "Reconnecting…";
    send({ type: "image_comfy_reconnect" });
  });

  function setMediaMode(next) {
    mediaMode = next === "video" ? "video" : "photo";
    $("mediaModePhoto")?.classList.toggle("on", mediaMode === "photo");
    $("mediaModePhoto")?.setAttribute("aria-selected", String(mediaMode === "photo"));
    $("mediaModeVideo")?.classList.toggle("on", mediaMode === "video");
    $("mediaModeVideo")?.setAttribute("aria-selected", String(mediaMode === "video"));
    const vidRow = $("mediaVideoRow");
    if (vidRow) vidRow.hidden = mediaMode !== "video";
    const promptEl = $("imgPrompt");
    if (promptEl) {
      promptEl.placeholder =
        mediaMode === "video"
          ? "Describe the video or camera motion (e.g. 'slow orbit around subject, golden hour')"
          : "Describe the image";
    }
    const goBtn = $("imgGo");
    if (goBtn) goBtn.textContent = mediaMode === "video" ? "Generate Video" : "Generate";
  }
  $("mediaModePhoto")?.addEventListener("click", () => setMediaMode("photo"));
  $("mediaModeVideo")?.addEventListener("click", () => setMediaMode("video"));

  $("imgPrompt").addEventListener("input", paint);
  $("imgHistory").addEventListener("change", (ev) => {
    if (ev.target.value) $("imgPrompt").value = ev.target.value;
    ev.target.value = "";
    paint();
  });
  $("imgExamples").addEventListener("change", (ev) => {
    if (ev.target.value) $("imgPrompt").value = ev.target.value;
    ev.target.value = "";
    paint();
  });
  $("imgImprove").addEventListener("click", () => {
    $("imgPrompt").value = improvePrompt($("imgPrompt").value);
    paint();
  });
  renderPromptTools();
  $("imgPrompt").addEventListener("keydown", (event) => {
    if (!isGenerateShortcut(event) || $("imgGo").disabled) return;
    event.preventDefault();
    $("imgGo").click();
  });
  $("imgGo").addEventListener("click", () => {
    const { width, height } = currentRequestedSize();
    lastAsked = { width, height };
    busy = true;
    progress = null;
    progressSince = null;
    error = "";
    note = "";
    const steps = Number($("imgSteps").value) || undefined;
    const count = batchCountFromInput($("imgCount").value);
    promptHistory = addPromptHistory(promptHistory, $("imgPrompt").value);
    savePromptHistory(globalThis.localStorage, promptHistory);
    renderPromptTools();
    let finalPrompt = $("imgPrompt").value;
    const pal = $("stPalette")?.value?.trim();
    if (pal) finalPrompt += `, color palette: ${pal}`;
    if ($("stTile")?.checked) finalPrompt += ", seamless tileable pattern";
    const lora = $("stLora")?.value?.trim();
    if (lora) finalPrompt += ` ${lora}`;
    if (mediaMode === "video") {
      send({
        type: "studio_pro_action",
        action: "video_motion",
        prompt: finalPrompt,
        durationSec: Number($("vidDuration")?.value || 4),
        fps: Number($("vidFps")?.value || 24),
        motion: $("vidMotion")?.value || "medium",
        ...(reference ? { referenceId: reference.id } : {}),
      });
      busy = false;
      note = "Video motion job queued via Studio Pro.";
      paint();
      return;
    }
    send({
      type: "image_generate",
      steps,
      count,
      threadId,
      prompt: finalPrompt,
      engine: $("imgEngine").value,
      width,
      height,
      ...readStudioRequest(root),
      ...referenceRequest(reference, $("imgRefStrength").value, $("imgRefMode").value),
    });
    paint();
  });
  $("imgFavFilter")?.addEventListener("click", () => {
    favsOnly = !favsOnly;
    $("imgFavFilter").setAttribute("aria-pressed", String(favsOnly));
    $("imgFavFilter").classList.toggle("on", favsOnly);
    paint();
  });
  $("imgQuickRefineGo")?.addEventListener("click", () => {
    const edit = $("imgQuickRefine")?.value?.trim();
    const latest = receipts[0];
    if (!edit || !latest?.id) return;
    $("imgQuickRefine").value = "";
    busy = true;
    note = `Refining latest image: "${edit}"…`;
    if (mediaMode === "video") {
      send({
        type: "studio_pro_action",
        action: "video_motion",
        prompt: $("imgPrompt")?.value?.trim() || edit,
        durationSec: Number($("vidDuration")?.value || 4),
        fps: Number($("vidFps")?.value || 24),
        motion: $("vidMotion")?.value || "medium",
        ...(reference ? { referenceId: reference.id } : {}),
      });
      busy = false;
      note = "Video motion job queued via Studio Pro.";
      paint();
      return;
    }
    send({
      type: "image_generate",
      threadId,
      prompt: edit,
      engine: $("imgEngine").value || "auto",
      op: "img2img",
      inputImageId: latest.id,
      strength: 0.55,
    });
    paint();
  });
  $("stEnhanceBtn")?.addEventListener("click", () => {
    const p = $("imgPrompt")?.value?.trim();
    if (!p) return;
    send({ type: "studio_pro_action", action: "enhance", prompt: p, styleId: $("stStyle")?.value || undefined });
  });
  $("stStyleStrength")?.addEventListener("input", () => {
    const el = $("stStyleStrengthVal");
    if (el) el.textContent = Number($("stStyleStrength").value).toFixed(2);
  });
  $("stPreviewPromptBtn")?.addEventListener("click", () => {
    const rawLora = ($("stLora")?.value || "").trim();
    const loras = [];
    const loraRe = /<lora:([^:>]+):([0-9.]+)>/gi;
    let lm;
    while ((lm = loraRe.exec(rawLora)) !== null) loras.push({ name: lm[1], weight: Number(lm[2]) });
    send({
      type: "studio_resolve_prompt",
      prompt: $("imgPrompt")?.value || "",
      params: {
        brandPalette: ($("stPalette")?.value || "").split(",").map((s) => s.trim()).filter(Boolean),
        seamlessTile: Boolean($("stTile")?.checked),
        loras,
        negativePrompt: $("stNeg")?.value || "",
      },
    });
  });
  $("stCanvasBtn")?.addEventListener("click", () => {
    openLiveSketchLayerCanvas({
      onGenerate: (sketchPrompt, dataUrl) => {
        if ($("imgPrompt") && sketchPrompt) $("imgPrompt").value = sketchPrompt;
        const b64 = base64FromDataUrl(dataUrl);
        if (b64) reference = { name: "sketch-layer.png", data: b64 };
        paint();
      },
    });
  });
  $("stUpscaleBtn")?.addEventListener("click", () => {
    const latest = receipts[0];
    showCreativeUpscaleSheet(latest?.id || "", {
      onRun: (opts) => {
        send({ type: "studio_pro_action", action: "upscale_creative", query: opts.imageId || latest?.id || "", ...opts });
      },
    });
  });
  $("stComfyImportBtn")?.addEventListener("click", () => {
    const body = openSheet(
      `<h3>📥 Import ComfyUI Workflow</h3>` +
        `<textarea id="comfyJsonIn" class="uxInput" rows="6" placeholder="Paste ComfyUI workflow JSON…"></textarea>` +
        `<div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="opt" id="comfyValGo">Validate & Bind</button>` +
        `<button type="button" class="opt" id="comfyValClose">Close</button></div>`,
    );
    body?.querySelector("#comfyValClose")?.addEventListener("click", () => closeSheet());
    body?.querySelector("#comfyValGo")?.addEventListener("click", () => {
      const raw = body.querySelector("#comfyJsonIn")?.value || "";
      send({ type: "workflow_import_comfy", raw });
      closeSheet();
    });
  });
  $("stCivitaiBtn")?.addEventListener("click", () => {
    const body = openSheet(
      `<h3>🔎 Civitai Model & LoRA Search</h3>` +
        `<input id="civQueryIn" class="uxInput" placeholder="Search Civitai (e.g. realism, anime, detail)…">` +
        `<div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="opt" id="civGo">Search</button>` +
        `<button type="button" class="opt" id="civClose">Close</button></div>`,
    );
    body?.querySelector("#civClose")?.addEventListener("click", () => closeSheet());
    body?.querySelector("#civGo")?.addEventListener("click", () => {
      const q = body.querySelector("#civQueryIn")?.value?.trim();
      if (q) send({ type: "studio_pro_action", action: "civitai_search", query: q, types: "LORA" });
      closeSheet();
    });
  });
  $("imgStop").addEventListener("click", () => send({ type: "image_stop" }));
  $("imgRefFile").addEventListener("change", () => {
    const file = $("imgRefFile").files?.[0];
    $("imgRefFile").value = "";
    if (!isReferenceFile(file)) {
      referenceNote = "Pick a PNG or JPEG of 8 MB or less.";
      return paint();
    }
    referenceNote = "Uploading the reference picture…";
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      // readAsDataURL gives "data:<type>;base64,<data>"; only the data goes to the host.
      const data = String(reader.result).split(",")[1] ?? "";
      send({ type: "image_reference", threadId, name: file.name, data });
    });
    reader.readAsDataURL(file);
    paint();
  });
  $("imgRefMode").addEventListener("change", paint);
  $("imgRefClear").addEventListener("click", () => {
    reference = null;
    referenceNote = "";
    paint();
  });
  $("imgSize").addEventListener("change", syncCustomRow);
  $("imgAspect").addEventListener("change", syncCustomRow);
  syncCustomRow();
  $("imgRecipe").addEventListener("change", paint);
  $("imgRecipeGo").addEventListener("click", () => {
    busy = true;
    progress = null;
    progressSince = null;
    error = "";
    note = "";
    send({
      type: "image_recipe_run",
      recipeId: $("imgRecipe").value,
      threadId,
      prompt: $("imgPrompt").value,
    });
    paint();
  });
  $("imgRecipes").addEventListener("click", () => openRecipes());
  $("imgSettings").addEventListener("click", () => {
    openSheet(`<h3>Image settings</h3>
      <label class="imgCheck"><input type="checkbox" id="imgUnrestricted" ${state?.unrestricted ? "checked" : ""} />
      Allow Unrestricted images on this computer</label>
      <p class="imgNote">Off by default. Only engines that allow it are used. Iris does not blur or filter pictures: each model decides what it makes. Iris refuses only sexual images of minors and of real people, in every mode. Notices say only "Image ready".</p>
      <label class="imgField"><span class="imgLabel">Quality</span>
        <select id="imgQuality" aria-label="Image quality">${qualityOptionsHtml(state?.quality)}</select></label>
      <p class="imgNote">Quality applies to GPT Image 2 on Venice, where the engine default is High. Other engines ignore it.</p>
      <p class="imgNote">${esc(state?.hardware || "")}</p>
      <button type="button" class="imgBtn" id="imgMeasure">Measure my engines</button>
      <button type="button" class="imgBtn" id="imgModels">Image models</button>
      <button type="button" class="imgBtn" data-close>Done</button>`);
    document.getElementById("imgMeasure")?.addEventListener("click", () => {
      send({ type: "image_measure" });
    });
    document.getElementById("imgUnrestricted")?.addEventListener("change", (ev) => {
      send({ type: "image_settings", unrestricted: ev.target.checked });
    });
    document.getElementById("imgQuality")?.addEventListener("change", (ev) => {
      send({ type: "image_settings", quality: qualityFromControl(ev.target.value) });
    });
    document.getElementById("imgModels")?.addEventListener("click", () => openModels());
  });
  function saveReceiptImage(r) {
    const finishSave = async (src) => {
      const base64 = base64FromDataUrl(src);
      if (!base64) {
        error = "Could not read that image to save.";
        return paint();
      }
      const result = await saveGalleryImage(
        { filename: galleryFileName(r), base64 },
        window,
        { onHostSave: (doc) => send({ type: "document_save_desktop", ...doc }) },
      );
      note =
        result === "saved" || result === "downloaded"
          ? `Saved ${galleryFileName(r)}.`
          : "Save cancelled.";
      paint();
    };
    const src = pictures.get(r.id);
    if (!src) {
      pendingSaveId = r.id;
      note = "Loading image to save…";
      paint();
      send({ type: "image_get", id: r.id });
      return;
    }
    return finishSave(src);
  }

  function loadPromptFromReceipt(r) {
    const promptEl = $("imgPrompt");
    if (promptEl) {
      promptEl.value = r.prompt || "";
      if (r.width && r.height) {
        const choice = sizeChoiceFor(r.width, r.height);
        $("imgSize").value = choice.size;
        if (choice.size === "custom") {
          $("imgCustomW").value = String(choice.customWidth);
          $("imgCustomH").value = String(choice.customHeight);
        }
        syncCustomRow();
      }
      if (r.steps) $("imgSteps").value = String(r.steps);
      promptEl.focus();
      promptEl.scrollIntoView?.({ block: "nearest" });
    }
    note = "Original prompt loaded — edit and click Generate.";
    return paint();
  }

  function openReceiptSheet(r) {
    openSheet(`<h3>Receipt</h3>${receiptLines(r)
      .map((l) => `<p>${esc(l)}</p>`)
      .join("")}
      <button type="button" class="imgBtn imgPrimary" data-gallery-open="1">Actions…</button>
      <button type="button" class="imgBtn" data-keep="1">Keep</button>
      <button type="button" class="imgBtn" data-keep="0">Discard</button>
      <button type="button" class="imgBtn" data-close>Close</button>`);
    document.querySelector("[data-gallery-open]")?.addEventListener("click", () => {
      closeSheet();
      openGalleryMenu(r);
    });
    document.querySelectorAll("[data-keep]").forEach((b) =>
      b.addEventListener("click", () => {
        send({ type: "image_rate", id: r.id, keep: b.dataset.keep === "1" });
        closeSheet();
      }),
    );
  }

  /** Long-press / right-click menu: Save, Edit prompt, Retry, Upscale, Delete. */
  function openGalleryMenu(r) {
    openSheet(galleryMenuHtml(r, esc));
    document.querySelectorAll("#sheet [data-gallery-action]").forEach((b) =>
      b.addEventListener("click", async () => {
        const action = b.dataset.galleryAction;
        closeSheet();
        if (action === "save") return saveReceiptImage(r);
        if (action === "prompt") return loadPromptFromReceipt(r);
        if (action === "delete") {
          send({ type: "image_delete", id: r.id });
          return;
        }
        if (action === "retry") {
          busy = true;
          progress = null;
          progressSince = null;
          error = "";
          note = "Retrying…";
          send({
            type: "image_generate",
            threadId,
            prompt: r.prompt,
            engine: r.engineId || "auto",
            width: r.width,
            height: r.height,
            ...(r.steps ? { steps: r.steps } : {}),
            ...(r.model ? { model: r.model } : {}),
          });
          return paint();
        }
        if (action === "fav") {
          if (favSet.has(r.id)) favSet.delete(r.id);
          else favSet.add(r.id);
          localStorage.setItem("iris.imgFavs", JSON.stringify([...favSet]));
          return paint();
        }
        if (action === "copySettings") {
          $("imgPrompt").value = r.prompt || "";
          if (r.seed != null && $("stSeed")) $("stSeed").value = String(r.seed);
          if (r.steps && $("imgSteps")) $("imgSteps").value = String(r.steps);
          note = "Copied image settings into composer ✓";
          return paint();
        }
        if (action === "compare") {
          const prev = receipts.find((x) => x.id !== r.id && pictures.get(x.id)) || r;
          showSplitCompareSheet(pictures.get(prev.id) || "", pictures.get(r.id) || "", {
            model: r.model || r.engineId || "auto",
            seed: r.seed ?? "random",
            size: `${r.width || "?"}x${r.height || "?"}`,
          });
          return;
        }
        if (action === "removeBg") {
          note = "Removing background…";
          send({ type: "studio_pro_action", action: "remove_bg", query: r.id });
          return paint();
        }
        if (action === "exportSvg") {
          note = "Exporting SVG vector…";
          send({ type: "studio_pro_action", action: "export_svg", query: r.id });
          return paint();
        }
        if (action === "metadata") {
          const body = openSheet(
            `<h3>ℹ Image Metadata</h3>` +
              `<pre class="artifactCode">${JSON.stringify({ id: r.id, prompt: r.prompt, model: r.model, engine: r.engineId, width: r.width, height: r.height, seed: r.seed, steps: r.steps, costUsd: r.costUsd }, null, 2)}</pre>` +
              `<button type="button" class="opt" id="metaClose">Close</button>`,
          );
          body?.querySelector("#metaClose")?.addEventListener("click", () => closeSheet());
          return;
        }
        if (action === "vary") {
          busy = true;
          progress = null;
          progressSince = null;
          error = "";
          note = "Making a variation…";
          send({ type: "image_generate", threadId, ...varyRequest(r) });
          return paint();
        }
        if (action === "reference") {
          const next = referenceFromReceipt(r);
          if (next) {
            reference = next;
            referenceNote = `${next.name} is set as the reference. Generate to change it.`;
          }
          return paint();
        }
        if (action === "upscale" || action === "upscale4") {
          busy = true;
          progress = null;
          progressSince = null;
          error = "";
          note = action === "upscale4" ? "Upscaling ×4…" : "Upscaling…";
          send({ type: "image_generate", threadId, ...upscaleRequest(r, action === "upscale4" ? 4 : 2) });
          return paint();
        }
      }),
    );
  }

  let pressTimer = 0;
  let pressMoved = false;
  $("imgGallery").addEventListener("pointerdown", (ev) => {
    const btn = ev.target.closest("[data-id]");
    if (!btn || btn.dataset.load || selecting) return;
    pressMoved = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      pressTimer = 0;
      const r = receipts.find((x) => x.id === btn.dataset.id);
      if (!r) return;
      menuOpened = true;
      openGalleryMenu(r);
    }, 480);
  });
  $("imgGallery").addEventListener("pointermove", () => {
    pressMoved = true;
    clearTimeout(pressTimer);
    pressTimer = 0;
  });
  $("imgGallery").addEventListener("pointerup", () => {
    clearTimeout(pressTimer);
    pressTimer = 0;
  });
  $("imgGallery").addEventListener("pointercancel", () => {
    clearTimeout(pressTimer);
    pressTimer = 0;
  });
  $("imgGallery").addEventListener("contextmenu", (ev) => {
    const btn = ev.target.closest("[data-id]");
    if (!btn || btn.dataset.load || selecting) return;
    ev.preventDefault();
    const r = receipts.find((x) => x.id === btn.dataset.id);
    if (!r) return;
    openGalleryMenu(r);
  });
  $("imgGallery").addEventListener("click", (ev) => {
    if (pressMoved || menuOpened) {
      menuOpened = false;
      return;
    }
    const btn = ev.target.closest("[data-id]");
    if (!btn) return;
    const r = receipts.find((x) => x.id === btn.dataset.id);
    if (!r) return;
    if (selecting && !btn.dataset.load) {
      if (selected.has(r.id)) selected.delete(r.id);
      else selected.add(r.id);
      return paint();
    }
    if (btn.dataset.load) {
      failed.delete(r.id);
      paint();
      return send({ type: "image_get", id: r.id });
    }
    const src = pictures.get(r.id);
    if (!src) return openReceiptSheet(r);
    openReceiptPreview(r);
  });

  /** The Models sheet: the folder, the local engines, and each catalogue model with the one button it offers. */
  function openModels() {
    openSheet(`<h3>Image models</h3>
      <p class="imgNote" id="mdlFolderText"></p>
      <div class="imgRow"><input id="mdlFolder" aria-label="ComfyUI models folder" placeholder="D:\\ComfyUI\\models\\checkpoints" />
        <button type="button" class="imgBtn" id="mdlSave">Save folder</button>
        <button type="button" class="imgBtn imgPrimary" id="mdlSetupLocal">Auto-setup &amp; connect</button></div>
      <p class="imgNote" id="mdlEngine"></p>
      <div class="imgRow"><button type="button" class="imgBtn" id="mdlCompatToggle">Compatible only: On</button></div>
      <p class="imgNote" id="mdlHwNote"></p>
      <div id="mdlRows" class="mdlRows"></div>
      <p class="imgNote" id="mdlNote" role="status"></p>
      <button type="button" class="imgBtn" id="mdlStop" hidden>Stop download</button>
      <button type="button" class="imgBtn" data-close>Done</button>`);
    const folderInput = document.getElementById("mdlFolder");
    if (folderInput && models) folderInput.value = models.folder || "";
    document.getElementById("mdlSave")?.addEventListener("click", () => {
      send({ type: "image_models_folder", folder: folderInput.value.trim() });
    });
    document.getElementById("mdlSetupLocal")?.addEventListener("click", () => {
      openProgressDialog("Local Image Engine Setup", "Detecting ComfyUI and connecting…");
      send({ type: "image_setup_local" });
    });
    document.getElementById("mdlCompatToggle")?.addEventListener("click", () => {
      const next = !(models?.compatibleOnly !== false);
      send({ type: "image_models", compatibleOnly: next });
    });
    document.getElementById("mdlStop")?.addEventListener("click", () => send({ type: "image_install_stop" }));
    document.getElementById("mdlRows")?.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-model-action]");
      if (!btn || btn.disabled) return;
      const row = models?.models.find((m) => m.id === btn.dataset.modelId);
      if (!row) return;
      if (btn.dataset.modelAction === "install") {
        modelNote = "";
        openProgressDialog(`Installing ${row.label}`, "Connecting to Hugging Face download…", "image_install_stop");
        send({ type: "image_install", id: row.id });
        return;
      }
      if (btn.dataset.modelAction === "toggle") {
        send({ type: "image_model_toggle", id: row.id, active: btn.dataset.modelActive === "1" });
        return;
      }
      if (btn.dataset.modelAction === "delete") {
        send({ type: "image_model_delete", id: row.id });
        return;
      }
      // A test runs as an ordinary image: the composer shows its progress and the gallery gets the picture.
      busy = true;
      note = `Making a test image with ${row.label}…`;
      send({
        type: "image_generate",
        threadId,
        prompt: TEST_PROMPT,
        engine: btn.dataset.engine,
        model: row.fileName,
        width: 512,
        height: 512,
      });
      closeSheet();
      paint();
    });
    send({ type: "image_models" });
    paintModels();
  }

  /** Repaints the rows of the open Models sheet. Does nothing while the sheet is closed. */
  function paintModels() {
    const rows = document.getElementById("mdlRows");
    if (!rows || !models) return;
    const folderInput = document.getElementById("mdlFolder");
    if (folderInput && !folderInput.value && models.folder) folderInput.value = models.folder;
    document.getElementById("mdlFolderText").textContent = folderText(models.folder);
    document.getElementById("mdlEngine").textContent = engineStatusText(models.engines);
    const hwEl = document.getElementById("mdlHwNote");
    if (hwEl) hwEl.textContent = models.hardwareNote || "";
    const compatBtn = document.getElementById("mdlCompatToggle");
    if (compatBtn) {
      const only = models.compatibleOnly !== false;
      compatBtn.textContent = only ? "Filter: Compatible with my hardware (Show all)" : "Showing all models (Filter to my hardware)";
    }
    document.getElementById("mdlNote").textContent = modelNote;
    document.getElementById("mdlStop").hidden = !models.active;
    rows.innerHTML = models.models
      .map((row) => {
        const v = modelRowView(row, models.active, models.engines);
        const bar = v.progress === null ? "" : `<div class="imgBar"><i style="width:${v.progress}%"></i></div>`;
        const reasonText = [v.compatReason, v.reason].filter(Boolean).join(" · ");
        const reason = reasonText ? `<p class="imgErr">${esc(reasonText)}</p>` : "";
        const button =
          v.action === "install" || v.action === "test"
            ? `<button type="button" class="imgBtn${v.action === "install" ? " imgPrimary" : ""}" data-model-action="${v.action}" data-model-id="${esc(row.id)}" data-engine="${esc(v.engineId || "")}"${v.enabled ? "" : " disabled"}>${esc(v.actionLabel)}</button>`
            : "";
        const toggleBtn = v.canToggle
          ? `<button type="button" class="imgBtn" data-model-action="toggle" data-model-id="${esc(row.id)}" data-model-active="${v.disabled ? "1" : "0"}">${v.disabled ? "Activate" : "Deactivate"}</button>`
          : "";
        const deleteBtn = v.canDelete
          ? `<button type="button" class="imgBtn" data-model-action="delete" data-model-id="${esc(row.id)}">Delete</button>`
          : "";
        const rank = v.rankBadge ? ` <span class="imgNote">(${esc(v.rankBadge)})</span>` : "";
        const censorBadge = ` <span class="imgNote" style="font-weight:600;color:${v.censored ? "#fbbf24" : "#6ee7b7"}">[${esc(v.censorLabel)}]</span>`;
        const styleNote = v.artStyle ? `<span class="imgNote">${esc(v.artStyle)}</span>` : "";
        const notes = v.notes ? `<span class="imgNote">${esc(v.notes)}</span>` : "";
        const sample = v.sampleImage
          ? `<img data-sample-img="1" src="${esc(v.sampleImage)}" alt="${esc(row.label)} sample" loading="lazy" style="width:128px;height:84px;object-fit:cover;border-radius:8px;margin:4px 0;border:1px solid var(--line,#333);" />`
          : "";
        return `<div class="mdlRow"><b>${esc(row.label)}</b>${rank}${censorBadge}${sample}<span class="imgNote">${esc(v.detail)}</span>${v.presetText ? `<span class="imgNote">${esc(v.presetText)}</span>` : ""}${styleNote}${notes}${bar}${reason}<div class="imgRow">${button}${toggleBtn}${deleteBtn}</div></div>`;
      })
      .join("");
  }

  /** Why the draft cannot be saved yet, or null. The phone asks for a name; the host would otherwise call it "Recipe". */
  function draftProblem() {
    return recipeProblem(draft.steps) || (draft.name.trim() ? null : "Give the recipe a name.");
  }

  /** Updates the note, Save and Add step only, so typing in the name field keeps its focus. */
  function paintBuilder() {
    const problem = draftProblem();
    const note = document.getElementById("imgRecipeProblem");
    const save = document.getElementById("imgRecipeSave");
    const add = document.getElementById("imgStepAdd");
    if (note) note.textContent = problem || "";
    if (save) save.disabled = Boolean(problem);
    if (add) add.disabled = draft.steps.length >= RECIPE_STEP_LIMIT;
  }

  /** The recipes sheet: each recipe with a Remove, and New recipe. */
  function openRecipes() {
    const rows = recipes
      .map(
        (r) => `<div class="imgRow" data-recipe="${esc(r.id)}">
          <span class="imgNote">${esc(recipeChoices([r])[0].label)}: ${esc(r.steps.map(stepLabel).join(" then "))}</span>
          <button type="button" class="imgBtn" data-remove="${esc(r.id)}">Remove</button>
        </div>`,
      )
      .join("");
    openSheet(`<h3>Recipes</h3>
      ${rows || `<p class="imgNote">No recipes yet. Each step feeds its picture to the next.</p>`}
      <button type="button" class="imgBtn imgPrimary" id="imgRecipeNew">New recipe</button>
      <button type="button" class="imgBtn" data-close>Close</button>`);
    document.getElementById("imgRecipeNew")?.addEventListener("click", () => {
      draft = { name: "", steps: [] };
      openBuilder();
    });
    document.querySelectorAll("#sheet [data-remove]").forEach((b) =>
      b.addEventListener("click", () => {
        send({ type: "image_recipe_remove", id: b.dataset.remove });
        b.closest("[data-recipe]")?.remove();
      }),
    );
  }

  /** The builder sheet. Step changes redraw it from the draft; typing only updates the note and Save. */
  function openBuilder() {
    const engines = engineChoices(state);
    const steps = draft.steps
      .map(
        (s, i) => `<div class="imgRow">
          <span class="imgNote">${i + 1}.</span>
          <select data-step-op="${i}" aria-label="Step ${i + 1} kind">${phoneStepOps()
            .map((op) => `<option value="${op}"${op === s.op ? " selected" : ""}>${esc(stepName(op))}</option>`)
            .join("")}</select>
          <select data-step-engine="${i}" aria-label="Step ${i + 1} engine">${engines
            .map((c) => `<option value="${esc(c.id)}"${c.id === s.engine ? " selected" : ""}>${esc(c.label)}</option>`)
            .join("")}</select>
          <button type="button" class="imgBtn" data-step-remove="${i}">Remove</button>
        </div>`,
      )
      .join("");
    openSheet(`<h3>New recipe</h3>
      <div class="imgRow"><input id="imgRecipeName" type="text" maxlength="60" placeholder="Name" aria-label="Recipe name" value="${esc(draft.name)}" /></div>
      ${steps}
      <button type="button" class="imgBtn" id="imgStepAdd">Add step</button>
      <p id="imgRecipeProblem" class="imgErr"></p>
      <button type="button" class="imgBtn imgPrimary" id="imgRecipeSave">Save recipe</button>
      <button type="button" class="imgBtn" data-close>Cancel</button>`);
    paintBuilder();
    document.getElementById("imgRecipeName")?.addEventListener("input", (ev) => {
      draft.name = ev.target.value;
      paintBuilder();
    });
    document.querySelectorAll("#sheet [data-step-op]").forEach((el) =>
      el.addEventListener("change", () => {
        draft.steps[Number(el.dataset.stepOp)].op = el.value;
        openBuilder();
      }),
    );
    document.querySelectorAll("#sheet [data-step-engine]").forEach((el) =>
      el.addEventListener("change", () => {
        draft.steps[Number(el.dataset.stepEngine)].engine = el.value;
        openBuilder();
      }),
    );
    document.querySelectorAll("#sheet [data-step-remove]").forEach((el) =>
      el.addEventListener("click", () => {
        draft.steps.splice(Number(el.dataset.stepRemove), 1);
        openBuilder();
      }),
    );
    document.getElementById("imgStepAdd")?.addEventListener("click", () => {
      draft.steps.push({ op: draft.steps.length ? "upscale" : "generate", engine: "auto" });
      openBuilder();
    });
    document.getElementById("imgRecipeSave")?.addEventListener("click", () => {
      send({
        type: "image_recipe_save",
        name: draft.name.trim(),
        steps: draft.steps.map((s) => ({ op: s.op, engine: s.engine })),
      });
    });
  }

  paint();
  return {
    /** Called when the tab opens. */
    open() {
      send({ type: "image_state" });
      send({ type: "image_list", threadId });
      send({ type: "image_recipe_list" });
    },
    handle(msg) {
      if (msg.type === "image_state") {
        state = msg;
        paint();
      } else if (msg.type === "image_progress") {
        if (!progress) progressSince = Date.now();
        progress = msg;
      }
      else if (msg.type === "image_list") {
        receipts = msg.receipts;
        // Request all images that aren't loaded or failed
        for (const r of receipts) {
          if (!pictures.has(r.id) && !failed.has(r.id)) {
            send({ type: "image_get", id: r.id });
          }
        }
        // Retry each failed image at most once per session to prevent 500ms retry storms (E-042).
        const toRetry = [...failed.keys()].filter((id) => !retriedOnce.has(id));
        if (toRetry.length > 0) {
          for (const id of toRetry) retriedOnce.add(id);
          setTimeout(() => {
            for (const id of toRetry) {
              const r = receipts.find((x) => x.id === id);
              if (r && !pictures.has(id)) send({ type: "image_get", id: r.id });
            }
          }, 1500);
        }
      } else if (msg.type === "studio_resolve_prompt_result") {
        const prevEl = $("stPromptPreview");
        if (prevEl) {
          prevEl.textContent = msg.prompt
            ? `Resolved: ${msg.prompt}${msg.negativePrompt ? `\nNeg: ${msg.negativePrompt}` : ""}`
            : "";
        }
      } else if (msg.type === "image_data") {
        failed.delete(msg.id);
        const meta = imageMime(msg.base64);
        const dataUrl = `data:${meta.mime};base64,${msg.base64}`;
        while (pictures.size > 100) {
          const oldest = pictures.keys().next().value;
          if (!oldest || oldest === msg.id) break;
          pictures.delete(oldest);
        }
        pictures.set(msg.id, dataUrl);
        if (pendingSaveId === msg.id) {
          const id = pendingSaveId;
          pendingSaveId = null;
          const r = receipts.find((x) => x.id === id);
          if (r) {
            void saveGalleryImage(
              {
                filename: galleryFileName(r),
                base64: msg.base64,
              },
              window,
              { onHostSave: (doc) => send({ type: "document_save_desktop", ...doc }) },
            ).then((result) => {
              note =
                result === "saved" || result === "downloaded"
                  ? `Saved ${galleryFileName(r)}.`
                  : "Save cancelled.";
              paint();
            });
          }
        }
      } else if (msg.type === "image_deleted") {
        pictures.delete(msg.id);
        failed.delete(msg.id);
        receipts = receipts.filter((r) => r.id !== msg.id);
        note = "Image deleted.";
      } else if (msg.type === "image_done") {
        busy = false;
        note = `${msg.why}${msg.notes?.length ? ` ${msg.notes.join(" ")}` : ""}`;
        const sized = renderedSizeNote(lastAsked, msg.receipts?.[0]);
        if (sized) note = `${note} ${sized}`.trim();
        receipts = [...msg.receipts, ...receipts];
        for (const r of msg.receipts) send({ type: "image_get", id: r.id });
      } else if (msg.type === "image_measure_plan") {
        openSheet(`<h3>Measure my engines</h3><p>${esc(measurePlanText(msg.plan))}</p>
          <p class="imgNote">Uses a fixed set of Safe prompts and writes one result per image. Auto uses them to pick.</p>
          <button type="button" class="imgBtn imgPrimary" id="imgMeasureGo">Run</button>
          <button type="button" class="imgBtn" data-close>Cancel</button>`);
        document.getElementById("imgMeasureGo")?.addEventListener("click", () => {
          // The cap is exactly what the sheet showed, so nothing costs more than the user saw.
          send({ type: "image_measure", confirm: true, capUsd: msg.plan.totalCostUsd });
          closeSheet();
          note = "Measuring your engines…";
          paint();
        });
      } else if (msg.type === "image_measure_done") {
        const skipped = msg.skipped.map((s) => `${s.id} (${s.reason})`).join(", ");
        note = `Measured ${msg.measured.length} engine(s).${skipped ? ` Skipped: ${skipped}.` : ""}`;
      } else if (msg.type === "image_recipe_list") recipes = msg.recipes || [];
      else if (msg.type === "image_recipe_saved") {
        recipes = [...recipes.filter((r) => r.id !== msg.recipe.id), msg.recipe];
        draft = null;
        closeSheet();
        note = `Saved "${msg.recipe.name}".`;
      } else if (msg.type === "image_recipe_removed") recipes = recipes.filter((r) => r.id !== msg.id);
      else if (msg.type === "image_recipe_step") {
        busy = true;
        progress = { step: msg.index, of: msg.of };
        note = recipeStepNote(msg);
      } else if (msg.type === "image_recipe_done") {
        busy = false;
        note = recipeDoneNote(msg);
        receipts = [...msg.receipts, ...receipts];
        for (const r of msg.receipts) send({ type: "image_get", id: r.id });
      } else if (msg.type === "image_reference_saved") {
        reference = { id: msg.id, name: msg.name };
        referenceNote = `${msg.name} is set as the reference (${msg.width}×${msg.height}).`;
      } else if (msg.type === "image_error" && msg.kind === "reference") {
        referenceNote = msg.reason || "The reference picture could not be used.";
      } else if (msg.type === "image_error" && msg.kind === "models") {
        modelNote = msg.reason;
      } else if (msg.type === "image_error" && msg.id) {
        // Per-image fetch failure — store the reason on the thumb so "Load image" becomes the reason text.
        // The thumb's click handler (line 399) calls image_get again, so the user can retry.
        failed.set(msg.id, msg.reason || "Load failed");
      } else if (msg.type === "image_error") {
        // Generation error without a specific image id.
        busy = false;
        error = errorLine(msg);
      } else if (msg.type === "image_models") {
        models = msg;
      } else if (msg.type === "image_setup_progress") {
        setupModal?.update(msg.step, msg.pct ?? 50, msg.log || msg.step);
        if (msg.done && msg.ok) note = "Local ComfyUI engine connected and ready.";
      } else if (msg.type === "image_install_progress") {
        if (models) models.active = { id: msg.id, done: msg.done, total: msg.total };
        const pct = msg.total > 0 ? Math.round((msg.done / msg.total) * 100) : 0;
        const mb = (msg.done / (1024 * 1024)).toFixed(1);
        const totMb = msg.total > 0 ? (msg.total / (1024 * 1024)).toFixed(1) : "?";
        setupModal?.update(`Downloading ${msg.id}… ${pct}% (${mb} / ${totMb} MB)`, pct);
      } else if (msg.type === "image_install_done") {
        const label = models?.models.find((m) => m.id === msg.id)?.label ?? msg.id;
        modelNote = `${label} is installed.`;
        setupModal?.update(`${label} installed!`, 100, `${label} installed.`);
        send({ type: "image_models" });
      } else if (msg.type === "image_install_error") {
        modelNote = msg.reason;
        setupModal?.update(`Install failed: ${msg.reason}`, 100, msg.reason);
        send({ type: "image_models" });
      } else return false;
      paint();
      paintModels();
      return true;
    },
  };
}
