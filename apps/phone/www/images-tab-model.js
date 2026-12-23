// Pure rules for the Images tab: what to show and when Generate is allowed. The DOM lives in images-tab.js.

const money = (usd) =>
  usd === null || usd === undefined
    ? "price unknown"
    : usd === 0
      ? "free"
      : `$${usd.toFixed(2)} an image`;

/** Mean seconds per image for one engine across this phone's past runs. Null when there are none. */
export function averageSeconds(engineId, receipts) {
  const runs = (Array.isArray(receipts) ? receipts : []).filter(
    (r) => r?.engineId === engineId && Number.isFinite(r.seconds) && r.seconds > 0,
  );
  if (!runs.length) return null;
  return runs.reduce((sum, r) => sum + r.seconds, 0) / runs.length;
}

/** "about 12 s an image (2 runs)" from this phone's runs, or a plain note when the engine has not run here yet. */
export function speedText(engineId, receipts) {
  const avg = averageSeconds(engineId, receipts);
  if (avg === null) return "speed not measured yet";
  const n = (Array.isArray(receipts) ? receipts : []).filter(
    (r) => r?.engineId === engineId && Number.isFinite(r.seconds) && r.seconds > 0,
  ).length;
  const shown = avg < 10 ? avg.toFixed(1) : String(Math.round(avg));
  return `about ${shown} s an image (${n} run${n === 1 ? "" : "s"})`;
}

/**
 * Auto first, then engines on this computer, then cloud. Each line says what is known about it.
 * Pass the phone's receipts to add measured speed; without them the lines keep the cost only.
 */
export function engineChoices(state, receipts) {
  const engines = state?.engines || [];
  const models = state?.models || [];
  const usable = engines.filter((e) => e.health !== "down");
  
  
  const rank = (e) => (e.kind === "local" ? 0 : 1);
  const rows = [...usable].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  
  const result = [
    { id: "auto", label: "Auto", detail: "Picks the engine for each prompt" },
    ...rows.map((e) => {
      const censorTag =
        e.censored === true ? "Censored · " : e.censored === false ? "Uncensored · " : "";
      return {
        id: e.id,
        label: e.id,
        detail: `${censorTag}${e.kind === "local" ? "This computer" : "Cloud"} · ${money(e.priceUsd)}${receipts ? ` · ${speedText(e.id, receipts)}` : ""}`,
      };
    }),
  ];
  
  // Every model is listed, censored or not: the model decides what it makes.
  for (const m of models || []) {
    result.push({
      id: m.id,
      label: m.label || m.id,
      detail: m.detail || "",
    });
  }
  
  return result;
}

/** Shown when no engine answers. Says why and what to do next. */
export function emptyStateText(state) {
  const usable = (state?.engines || []).filter((e) => e.health !== "down");
  return usable.length
    ? ""
    : "No image engine found. Start one on this computer or add a cloud key.";
}

export function canGenerate(state, prompt, busy) {
  const usable = (state?.engines || []).some((e) => e.health !== "down");
  return usable && !busy && String(prompt || "").trim().length > 0;
}

/** The badge on the tab while Unrestricted is on. Null in Safe mode. */
export function modeBadge(state) {
  return state?.unrestricted ? "Unrestricted" : null;
}

/** The lines on an image's receipt. "Sent as" is the exact text the engine got. */
export function receiptLines(r) {
  return [
    `Engine: ${r.engineId}${r.model ? ` (${r.model})` : ""}`,
    `Size: ${r.width}×${r.height}${r.steps ? ` · ${r.steps} steps` : ""}`,
    `Seed: ${r.seed ?? "not reported"}`,
    `Time: ${r.seconds.toFixed(1)}s · Cost: ${r.costUsd === 0 ? "free" : `$${r.costUsd.toFixed(2)}`}`,
    `Sent as: ${r.sentPrompt}`,
  ];
}


/** A fix hint for a failure the user can act on, or null. Memory failures get the plain fix, not the engine's text. */
export function errorHint(reason) {
  return /out of memory|not enough memory|cuda.*memory|vram/i.test(String(reason || ""))
    ? "Not enough video memory for this image. Close other apps that use the graphics card or raise the pagefile, then try again."
    : null;
}

/** The line shown for a run that failed, naming the reason. */
export function errorLine(msg) {
  if (msg?.kind === "blocked") return `Not made: ${msg.reason}`;
  return errorHint(msg?.reason) || msg?.reason || "The image could not be made.";
}

/** The sheet text before "Measure my engines" runs: what it will cost, so the user can say no. */
export function measurePlanText(plan) {
  const n = plan?.engines?.length || 0;
  if (!n) return "No engine to measure.";
  const exact = plan.totalCostUsd === 0 && !plan.priceUnknown;
  const unknown = plan.priceUnknown ? " or more (a price is unknown)" : "";
  const cost = exact ? "free" : `about $${plan.totalCostUsd.toFixed(2)}${unknown}`;
  return `Measure ${n} engine${n === 1 ? "" : "s"}, ${plan.engines[0].images} images each. Cost: ${cost}.`;
}

/** Elapsed time and time left, from the steps done so far. Shown only once a step has run and the start is known. */
function clockText(sec) {
  return sec < 60 ? `${Math.round(sec)}s` : `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`;
}

export function progressDetail(p, startedAt, now) {
  if (!p || !(p.of > 0)) return "";
  const step = Math.max(0, Math.min(p.step, p.of));
  const head = `Step ${step} of ${p.of}`;
  if (startedAt == null || now == null || step <= 0) return head;
  const elapsed = Math.max(0, (now - startedAt) / 1000);
  const parts = [head, `${clockText(elapsed)} elapsed`];
  if (step < p.of) parts.push(`about ${clockText((elapsed / step) * (p.of - step))} left`);
  return parts.join(" · ");
}

export function progressPercent(p) {
  return p && p.of > 0 ? Math.min(100, Math.round((p.step / p.of) * 100)) : 0;
}

const STEP_NAMES = { generate: "Generate", img2img: "Img2img", inpaint: "Inpaint", upscale: "Upscale" };

/** What a step's op is called on the phone. */
export function stepName(op) {
  return STEP_NAMES[op] || op;
}

/** The recipes as the picker shows them: name and step count. */
export function recipeChoices(recipes) {
  return (recipes || []).map((r) => ({
    id: r.id,
    label: `${r.name} (${r.steps.length} step${r.steps.length === 1 ? "" : "s"})`,
  }));
}

/** One step in words: what it does and where it runs. */
export function stepLabel(step) {
  return `${stepName(step.op)} on ${step.engine}`;
}

/** The step kinds the phone can set up. Inpaint is left out: it needs a mask, and the phone cannot paint one yet. */
export function phoneStepOps() {
  return ["generate", "img2img", "upscale"];
}

/** The most steps a recipe may have. Matches the host's MAX_RECIPE_STEPS. */
export const RECIPE_STEP_LIMIT = 8;

/** Why a draft cannot be saved, or null. Mirrors the host's rules, so Save is enabled only when the host would accept. */
export function recipeProblem(steps) {
  if (!steps || steps.length === 0) return "Add at least one step.";
  if (steps.length > RECIPE_STEP_LIMIT) return `A recipe can have at most ${RECIPE_STEP_LIMIT} steps.`;
  if (steps[0].op !== "generate") return "Start with Generate: the first step makes the picture.";
  return null;
}

/** Run recipe needs a chosen recipe, and the same conditions as Generate. */
export function canRunRecipe(recipeId, prompt, busy, state) {
  return Boolean(recipeId) && canGenerate(state, prompt, busy);
}

/** The line while a recipe runs: which step is going, and on which engine. */
export function recipeStepNote(msg) {
  return `Step ${msg.index + 1} of ${msg.of} on ${msg.engine}.`;
}

/** The line when a recipe finishes: how many images it made. */
export function recipeDoneNote(msg) {
  const n = msg?.receipts?.length || 0;
  return `Recipe finished: ${n} image${n === 1 ? "" : "s"}.`;
}

/** How many images one Generate makes: the number the user picked, kept between 1 and 4. */
export const BATCH_COUNT_MAX = 4;
export function batchCountFromInput(raw) {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(BATCH_COUNT_MAX, n);
}

/**
 * The Studio drawer's seed and negative prompt, as request fields. A blank or -1 seed, or an empty
 * prompt, is left out so the host keeps its own default (a random seed, no negative prompt).
 */
export function studioRequestFields(seedRaw, negativeRaw) {
  const out = {};
  if (seedRaw !== undefined && seedRaw !== null && String(seedRaw).trim() !== "") {
    const seed = Math.floor(Number(seedRaw));
    if (Number.isFinite(seed) && seed >= 0) out.seed = seed;
  }
  const negativePrompt = String(negativeRaw ?? "").trim();
  if (negativePrompt) out.negativePrompt = negativePrompt;
  return out;
}

/** Ctrl+Enter (or Cmd+Enter) on the prompt starts a run. Plain Enter keeps its new-line job. */
export function isGenerateShortcut(event) {
  return event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
}

/**
 * One line for the ComfyUI badge: connection state, then the latest run on this phone. Receipts are newest first.
 * "not running" means the host found no ComfyUI engine at all.
 */
export function comfyHealthLine(state, receipts) {
  const engine = (state?.engines || []).find((e) => e.id === "comfyui");
  if (!engine) return "ComfyUI: not running on this computer";
  if (engine.health === "down") return "ComfyUI: not answering";
  const last = (Array.isArray(receipts) ? receipts : []).find(
    (r) => r?.engineId === "comfyui" && Number.isFinite(r.seconds),
  );
  const conn = engine.health === "healthy" ? "connected" : String(engine.health || "unknown");
  return last
    ? `ComfyUI: ${conn} · last run ${last.seconds.toFixed(1)} s`
    : `ComfyUI: ${conn} · no run yet on this phone`;
}

/** Custom sizes: each side is a multiple of 64 between 256 and 2048. */
export const SIZE_MIN = 256;
export const SIZE_MAX = 2048;
export const SIZE_STEP = 64;

/** The Quality choices in the Media tab's Image settings. The empty value is the engine's own default (High on GPT Image 2). */
export const QUALITY_CHOICES = [
  ["", "Engine default"],
  ["low", "Low"],
  ["medium", "Medium"],
  ["high", "High"],
];

/** The options for the Quality select, with the saved quality selected. No quality saved selects the engine default. */
export function qualityOptionsHtml(saved) {
  const current = saved || "";
  return QUALITY_CHOICES.map(
    ([value, label]) =>
      `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`,
  ).join("");
}

/** The quality to send for the select's value: a known quality, or null for the engine default. */
export function qualityFromControl(value) {
  const hit = QUALITY_CHOICES.find(([v]) => v !== "" && v === value);
  return hit ? hit[0] : null;
}

/** The aspect choices. "" keeps the size as chosen; any other value overrides it (see requestedSize). */
export const ASPECT_CHOICES = [
  ["", "Size as chosen"],
  ["1:1", "1:1"],
  ["4:3", "4:3"],
  ["3:4", "3:4"],
  ["3:2", "3:2"],
  ["2:3", "2:3"],
  ["16:9", "16:9"],
  ["9:16", "9:16"],
];

/** One typed side, rounded to the nearest 64 and kept between 256 and 2048. Blank or not a number gives null. */
export function snapSide(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const snapped = Math.round(n / SIZE_STEP) * SIZE_STEP;
  return Math.min(SIZE_MAX, Math.max(SIZE_MIN, snapped));
}

function parseAspect(aspect) {
  const m = /^(\d+):(\d+)$/.exec(String(aspect ?? ""));
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}

/**
 * The size a run asks for. A preset uses its own width and height; "custom" uses the typed ones
 * (a blank side falls back to 1024). The rule for the aspect: any aspect other than "Size as chosen"
 * wins over the size. It keeps the longer side of the chosen size and sets the other side from the ratio.
 * Every returned side is a multiple of 64.
 */
export function requestedSize({ size, customWidth, customHeight, aspect } = {}) {
  let width;
  let height;
  if (size === "custom") {
    width = snapSide(customWidth) ?? 1024;
    height = snapSide(customHeight) ?? 1024;
  } else {
    [width, height] = String(size || "1024x1024")
      .split("x")
      .map(Number);
  }
  const ratio = parseAspect(aspect);
  if (ratio) {
    const long = Math.max(width, height);
    if (ratio.w >= ratio.h) {
      width = long;
      height = (long * ratio.h) / ratio.w;
    } else {
      height = long;
      width = (long * ratio.w) / ratio.h;
    }
    width = snapSide(width);
    height = snapSide(height);
  }
  return { width, height };
}

/** The Size select and custom fields that show a given size, for loading a receipt's prompt back in. */
export function sizeChoiceFor(width, height) {
  const preset = `${width}x${height}`;
  if (["1024x1024", "1536x1024", "1024x1536"].includes(preset)) return { size: preset };
  return { size: "custom", customWidth: width, customHeight: height };
}

/** After a run: says the real size when the host rendered at a different size from the one asked for. */
export function renderedSizeNote(asked, receipt) {
  if (!receipt?.width || !receipt?.height || !asked?.width || !asked?.height) return "";
  if (receipt.width === asked.width && receipt.height === asked.height) return "";
  return `Rendered at ${receipt.width}×${receipt.height}; you asked for ${asked.width}×${asked.height}.`;
}

/** The largest reference picture the phone will upload. Matches the host's stored-image limit. */
export const REFERENCE_MAX_BYTES = 8 * 1024 * 1024;

/** How far an img2img run may change the reference: 0.05 keeps it almost whole, 1 replaces it. */
export function clampStrength(value) {
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  if (!Number.isFinite(n)) return 0.6;
  return Math.min(1, Math.max(0.05, n));
}

/** True when a reference mode takes the strength control: img2img changes the picture by it, style has none. */
export function usesStrength(mode) {
  return mode !== "style";
}

/** True when a healthy engine declares the style op, so the Match its style choice can run. */
export function styleAvailable(state) {
  return (state?.engines || []).some(
    (e) => e.health !== "down" && Array.isArray(e.ops) && e.ops.includes("style"),
  );
}

/**
 * The fields a run adds to ask for the stored reference: an img2img run at the chosen strength, or a style pass that
 * matches the picture's look. Empty when no reference is set. Img2img is the default mode.
 */
export function referenceRequest(reference, strength, mode = "img2img") {
  if (!reference?.id) return {};
  if (mode === "style") return { op: "style", inputImageId: reference.id };
  return { op: "img2img", inputImageId: reference.id, strength: clampStrength(strength) };
}

/** True for a PNG or JPEG the host will take as a reference: non-empty and within the size limit. */
export function isReferenceFile(file) {
  if (!file) return false;
  if (file.type !== "image/png" && file.type !== "image/jpeg") return false;
  return file.size > 0 && file.size <= REFERENCE_MAX_BYTES;
}
