// The Images tab: prompt, engine picker, progress, gallery and receipts. Rules live in images-tab-model.js.
import {
  canGenerate,
  canRunRecipe,
  emptyStateText,
  engineChoices,
  errorLine,
  isBlurred,
  measurePlanText,
  modeBadge,
  phoneStepOps,
  progressPercent,
  receiptLines,
  RECIPE_STEP_LIMIT,
  recipeChoices,
  recipeDoneNote,
  recipeProblem,
  recipeStepNote,
  stepLabel,
  stepName,
} from "./images-tab-model.js";
import { engineStatusText, folderText, modelRowView, TEST_PROMPT } from "./images-models-model.js";
import {
  base64FromDataUrl,
  galleryFileName,
  galleryMenuHtml,
} from "./images-gallery-menu.js";
import { saveGalleryImage } from "./images-save.js";
import { closeSheet, openSheet } from "./shell.js";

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
];

/** Binds the tab. send(msg) goes to the host; the returned handle() takes the host's image_* replies. */
export function bindImagesTab({ root, send, threadId }) {
  let state = null;
  let busy = false;
  let progress = null;
  let note = "";
  let error = "";
  let receipts = [];
  const revealed = new Set();
  const pictures = new Map();
  let recipes = [];
  // The recipe the builder sheet is drawing. Null until "New recipe" is tapped.
  let draft = null;
  // The Models sheet's last host reply, and a note about the last install or folder change.
  let models = null;
  let modelNote = "";
  /** When Save needs bytes that are not loaded yet, finish after the next image_data for this id. */
  let pendingSaveId = null;
  let menuOpened = false;

  root.innerHTML = `
    <div class="imgWrap">
      <div class="imgTop"><b>Images</b><span id="imgBadge" class="imgBadge" hidden></span>
        <button type="button" id="imgSettings" class="imgBtn">Settings</button></div>
      <p id="imgEmpty" class="imgEmpty"></p>
      <textarea id="imgPrompt" rows="3" placeholder="Describe the image"></textarea>
      <div class="imgRow">
        <select id="imgEngine" aria-label="Engine"></select>
        <select id="imgSize" aria-label="Size">${SIZES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
        <input id="imgSteps" type="number" min="1" max="150" inputmode="numeric" placeholder="Steps" aria-label="Steps" />
        <button type="button" id="imgGo" class="imgBtn imgPrimary">Generate</button>
      </div>
      <div class="imgRow">
        <select id="imgRecipe" aria-label="Recipe"></select>
        <button type="button" id="imgRecipeGo" class="imgBtn">Run recipe</button>
        <button type="button" id="imgRecipes" class="imgBtn">Recipes</button>
      </div>
      <div id="imgRun" class="imgRun" hidden><div class="imgBar"><i id="imgFill"></i></div>
        <button type="button" id="imgStop" class="imgBtn">Stop</button></div>
      <p id="imgWhy" class="imgNote"></p><p id="imgErr" class="imgErr" role="alert"></p>
      <div id="imgGallery" class="imgGallery"></div>
    </div>`;
  const $ = (id) => root.querySelector(`#${id}`);

  function paint() {
    const badge = modeBadge(state);
    $("imgBadge").hidden = !badge;
    $("imgBadge").textContent = badge || "";
    $("imgEmpty").textContent = emptyStateText(state);
    const keep = $("imgEngine").value || "auto";
    $("imgEngine").innerHTML = engineChoices(state)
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
    $("imgWhy").textContent = note;
    $("imgErr").textContent = error;
    $("imgGallery").innerHTML = receipts
      .map((r) => {
        const src = pictures.get(r.id);
        const blur = isBlurred(r, revealed) ? " imgBlur" : "";
        return src
          ? `<button type="button" class="imgThumb${blur}" data-id="${esc(r.id)}"><img alt="${esc(r.prompt)}" src="${src}" /></button>`
          : `<button type="button" class="imgThumb" data-id="${esc(r.id)}" data-load="1">Load image</button>`;
      })
      .join("");
  }

  $("imgPrompt").addEventListener("input", paint);
  $("imgGo").addEventListener("click", () => {
    const [width, height] = $("imgSize").value.split("x").map(Number);
    busy = true;
    progress = null;
    error = "";
    note = "";
    const steps = Number($("imgSteps").value) || undefined;
    send({
      type: "image_generate",
      steps,
      threadId,
      prompt: $("imgPrompt").value,
      engine: $("imgEngine").value,
      width,
      height,
    });
    paint();
  });
  $("imgStop").addEventListener("click", () => send({ type: "image_stop" }));
  $("imgRecipe").addEventListener("change", paint);
  $("imgRecipeGo").addEventListener("click", () => {
    busy = true;
    progress = null;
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
      <p class="imgNote">Off by default. Only engines that allow it are used, results are blurred until tapped, and notices say only "Image ready". Some content is never made in any mode.</p>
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
    document.getElementById("imgModels")?.addEventListener("click", () => openModels());
  });
  /** Long-press / right-click menu: Save, Retry, Upscale, Delete. */
  function openGalleryMenu(r) {
    openSheet(galleryMenuHtml(r, esc));
    document.querySelectorAll("#sheet [data-gallery-action]").forEach((b) =>
      b.addEventListener("click", async () => {
        const action = b.dataset.galleryAction;
        closeSheet();
        if (action === "save") {
          const finishSave = async (src) => {
            const base64 = base64FromDataUrl(src);
            if (!base64) {
              error = "Could not read that image to save.";
              return paint();
            }
            const result = await saveGalleryImage({
              filename: galleryFileName(r),
              base64,
            });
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
        if (action === "delete") {
          send({ type: "image_delete", id: r.id });
          return;
        }
        if (action === "retry") {
          busy = true;
          progress = null;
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
        if (action === "upscale") {
          busy = true;
          progress = null;
          error = "";
          note = "Upscaling…";
          send({
            type: "image_generate",
            threadId,
            prompt: r.prompt || "upscale",
            engine: "auto",
            op: "upscale",
            inputImageId: r.id,
            scale: 2,
            width: Math.min(8192, (r.width || 1024) * 2),
            height: Math.min(8192, (r.height || 1024) * 2),
          });
          return paint();
        }
      }),
    );
  }

  let pressTimer = 0;
  let pressMoved = false;
  $("imgGallery").addEventListener("pointerdown", (ev) => {
    const btn = ev.target.closest("[data-id]");
    if (!btn || btn.dataset.load) return;
    pressMoved = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      pressTimer = 0;
      const r = receipts.find((x) => x.id === btn.dataset.id);
      if (!r || isBlurred(r, revealed)) return;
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
    if (!btn || btn.dataset.load) return;
    ev.preventDefault();
    const r = receipts.find((x) => x.id === btn.dataset.id);
    if (!r || isBlurred(r, revealed)) return;
    menuOpened = true;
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
    if (btn.dataset.load) return send({ type: "image_get", id: r.id });
    if (isBlurred(r, revealed)) {
      revealed.add(r.id);
      return paint();
    }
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
  });

  /** The Models sheet: the folder, the local engines, and each catalogue model with the one button it offers. */
  function openModels() {
    openSheet(`<h3>Image models</h3>
      <p class="imgNote" id="mdlFolderText"></p>
      <div class="imgRow"><input id="mdlFolder" aria-label="ComfyUI models folder" placeholder="D:\\ComfyUI\\models\\checkpoints" />
        <button type="button" class="imgBtn" id="mdlSave">Save folder</button></div>
      <p class="imgNote" id="mdlEngine"></p>
      <div id="mdlRows" class="mdlRows"></div>
      <p class="imgNote" id="mdlNote" role="status"></p>
      <button type="button" class="imgBtn" id="mdlStop" hidden>Stop download</button>
      <button type="button" class="imgBtn" data-close>Done</button>`);
    const folderInput = document.getElementById("mdlFolder");
    if (folderInput && models) folderInput.value = models.folder || "";
    document.getElementById("mdlSave")?.addEventListener("click", () => {
      send({ type: "image_models_folder", folder: folderInput.value.trim() });
    });
    document.getElementById("mdlStop")?.addEventListener("click", () => send({ type: "image_install_stop" }));
    document.getElementById("mdlRows")?.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-model-action]");
      if (!btn || btn.disabled) return;
      const row = models?.models.find((m) => m.id === btn.dataset.modelId);
      if (!row) return;
      if (btn.dataset.modelAction === "install") {
        modelNote = "";
        send({ type: "image_install", id: row.id });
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
    document.getElementById("mdlFolderText").textContent = folderText(models.folder);
    document.getElementById("mdlEngine").textContent = engineStatusText(models.engines);
    document.getElementById("mdlNote").textContent = modelNote;
    document.getElementById("mdlStop").hidden = !models.active;
    rows.innerHTML = models.models
      .map((row) => {
        const v = modelRowView(row, models.active, models.engines);
        const bar = v.progress === null ? "" : `<div class="imgBar"><i style="width:${v.progress}%"></i></div>`;
        const reason = v.reason ? `<p class="imgErr">${esc(v.reason)}</p>` : "";
        const button =
          v.action === "install" || v.action === "test"
            ? `<button type="button" class="imgBtn${v.action === "install" ? " imgPrimary" : ""}" data-model-action="${v.action}" data-model-id="${esc(row.id)}" data-engine="${esc(v.engineId || "")}"${v.enabled ? "" : " disabled"}>${esc(v.actionLabel)}</button>`
            : "";
        return `<div class="mdlRow"><b>${esc(row.label)}</b><span class="imgNote">${esc(v.detail)}</span>${bar}${reason}${button}</div>`;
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
      if (msg.type === "image_state") state = msg;
      else if (msg.type === "image_progress") progress = msg;
      else if (msg.type === "image_list") {
        receipts = msg.receipts;
        for (const r of receipts) if (!pictures.has(r.id)) send({ type: "image_get", id: r.id });
      } else if (msg.type === "image_data") {
        const meta = imageMime(msg.base64);
        pictures.set(msg.id, `data:${meta.mime};base64,${msg.base64}`);
        if (pendingSaveId === msg.id) {
          const id = pendingSaveId;
          pendingSaveId = null;
          const r = receipts.find((x) => x.id === id);
          if (r) {
            void saveGalleryImage({
              filename: galleryFileName(r),
              base64: msg.base64,
            }).then((result) => {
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
        revealed.delete(msg.id);
        receipts = receipts.filter((r) => r.id !== msg.id);
        note = "Image deleted.";
      } else if (msg.type === "image_done") {
        busy = false;
        note = `${msg.why}${msg.notes?.length ? ` ${msg.notes.join(" ")}` : ""}`;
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
      } else if (msg.type === "image_error" && msg.kind === "models") {
        modelNote = msg.reason;
      } else if (msg.type === "image_error") {
        busy = false;
        error = errorLine(msg);
      } else if (msg.type === "image_models") {
        models = msg;
      } else if (msg.type === "image_install_progress") {
        if (models) models.active = { id: msg.id, done: msg.done, total: msg.total };
      } else if (msg.type === "image_install_done") {
        const label = models?.models.find((m) => m.id === msg.id)?.label ?? msg.id;
        modelNote = `${label} is installed.`;
        send({ type: "image_models" });
      } else if (msg.type === "image_install_error") {
        modelNote = msg.reason;
        send({ type: "image_models" });
      } else return false;
      paint();
      paintModels();
      return true;
    },
  };
}
