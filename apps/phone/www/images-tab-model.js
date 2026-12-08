// Pure rules for the Images tab: what to show and when Generate is allowed. The DOM lives in images-tab.js.

const money = (usd) =>
  usd === null || usd === undefined
    ? "price unknown"
    : usd === 0
      ? "free"
      : `$${usd.toFixed(2)} an image`;

/** Auto first, then engines on this computer, then cloud. Each line says what is known about it. */
export function engineChoices(state) {
  const engines = state?.engines || [];
  const models = state?.models || [];
  const unrestricted = state?.unrestricted === true;
  const usable = engines.filter((e) => e.health !== "down");
  
  // In unrestricted mode, hide censored-only engines
  const filtered = unrestricted
    ? usable.filter((e) => !(e.censored === true && e.uncensored !== true))
    : usable;
  
  const rank = (e) => (e.kind === "local" ? 0 : 1);
  const rows = [...filtered].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  
  const result = [
    { id: "auto", label: "Auto", detail: "Picks the engine for each prompt" },
    ...rows.map((e) => {
      const censorTag =
        e.censored === true ? "Censored · " : e.censored === false ? "Uncensored · " : "";
      return {
        id: e.id,
        label: e.id,
        detail: `${censorTag}${e.kind === "local" ? "This computer" : "Cloud"} · ${money(e.priceUsd)}`,
      };
    }),
  ];
  
  // Add models, filtering censored ones in unrestricted mode
  for (const m of models || []) {
    if (unrestricted && m.censored) continue;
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

/** Unrestricted images stay blurred in the gallery until tapped. */
export function isBlurred(receipt, revealed) {
  return receipt.contentMode === "unrestricted" && !revealed.has(receipt.id);
}

/** The line shown for a run that failed, naming the reason. */
export function errorLine(msg) {
  return msg?.kind === "blocked"
    ? `Not made: ${msg.reason}`
    : msg?.reason || "The image could not be made.";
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
