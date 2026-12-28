/**
 * Markup for the Legs sheet, as one list. Every leg and every local model is one bar, drawn the same way: a status dot,
 * a name with a line under it, the state tag in a fixed slot, then one action in a fixed slot at the right. Red removes
 * (Disconnect, Uninstall); green adds (Connect, Install). Collapse idle folds the idle bars into one line (legs-idle-model.js).
 */
import { canDisconnect, splitLegsForSheet } from "./leg-disconnect-model.js";
import { idleLineHtml, legIsOn } from "./legs-idle-model.js";
import { sortAlpha } from "./list-sort.js";
import { replitHandoffHtml } from "./replit-handoff.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ROW_OPEN = '<div class="optRow legRow">';
const ROW_OPEN_DISABLED = '<div class="optRow legRow legDisabled">';

const LOCAL_SORTS = [
  ["model", "Name"],
  ["params", "Params"],
  ["aa", "AA"],
  // AA's coding-agent index. A model AA publishes only that score for (Qwen 3.5 27B) ranks here, not by its Intelligence Index.
  ["coding", "Coding"],
  ["hf", "HF Score"],
  ["est", "Est"],
  ["vram", "VRAM"],
  ["disk", "Disk"],
  ["status", "Status"],
];

/** Formats parameter count for aligned display (e.g. `29.78` -> `30B`, `35B-A3B` from label). */
export function formatParamsLabel(m) {
  if (m?.paramsLabel) return String(m.paramsLabel);
  if (typeof m?.paramsB === "number" && Number.isFinite(m.paramsB) && m.paramsB > 0) {
    const val =
      m.paramsB >= 20 || Math.round(m.paramsB * 10) % 10 === 0
        ? Math.round(m.paramsB)
        : Math.round(m.paramsB * 10) / 10;
    return `${val}B`;
  }
  const hit = /(\d+(?:\.\d+)?)\s*B(?:-A(\d+(?:\.\d+)?)B)?/i.exec(String(m?.label || ""));
  if (hit?.[1]) return hit[2] ? `${hit[1]}B-A${hit[2]}B` : `${hit[1]}B`;
  return "—";
}

function numericParams(m) {
  if (typeof m?.paramsB === "number" && Number.isFinite(m.paramsB)) return m.paramsB;
  const hit = /(\d+(?:\.\d+)?)\s*B/i.exec(String(m?.paramsLabel || m?.label || ""));
  return hit?.[1] ? Number(hit[1]) : -1;
}

/** Legs in use, in name order, then the legs disconnected in Iris, also in name order. */
export function orderLegs(legs) {
  const { live, off } = splitLegsForSheet(legs);
  const byName = (leg) => leg.label || leg.id;
  return [...sortAlpha(live, byName), ...sortAlpha(off, byName)];
}

/** The status line under a leg's name. */
function legSubLine(leg, on, isCur, autoMode) {
  if (on) {
    const state = isCur ? (autoMode ? "Active (Auto)" : "Active") : "Connected";
    return leg.model ? `${state} · ${leg.model}` : state;
  }
  if (leg.authLost) return leg.setup || "Authorization lost · tap Reauthorize";
  return leg.setup || "Not connected";
}

/** The state slot of a leg that is not disconnected: the leg in use shows Active and a blue tick, a leg not ready shows Reconnect. */
function legStateHtml(on, isCur, leg) {
  if (!on) return `<span class="tag bad">${leg.authLost ? "Reauthorize" : "Reconnect"}</span>`;
  if (isCur) return '<span class="tag">Active</span><span class="legTick" aria-hidden="true">✓</span>';
  return "";
}

/** One leg as one bar: its pick (or, when disconnected, its name), the state in its slot, and the action at the right. */
export function legRowHtml(leg, { autoMode = true, activeLeg = null, hideable = false } = {}) {
  const off = Boolean(leg.disconnected);
  const on = legIsOn(leg);
  const isCur = on && (autoMode || leg.id === activeLeg);
  const id = esc(leg.id);
  const dot = `<span class="dot${on ? " ok" : " bad"}"></span>`;
  const name = esc(leg.label || leg.id);
  // Hide is offered only on a command-line leg already disconnected in Iris: the one row with no Disconnect control.
  const hideBtn =
    hideable && leg.disconnectable && !canDisconnect(leg) ? `<button type="button" class="legAct hide" data-leg-hide="${id}">Hide</button>` : "";
  let pick;
  let state = "";
  if (off) {
    const sub = "Disconnected in Iris · not used for routing";
    pick = `<div class="legPick off">${dot}<span class="lbl">${name}<span class="sub">${esc(sub)}</span></span></div>`;
    state = hideBtn;
  } else {
    const sub = esc(legSubLine(leg, on, isCur, autoMode));
    pick =
      `<button type="button" class="legPick${isCur ? " cur" : ""}" data-leg="${id}">${dot}` +
      `<span class="lbl">${name}<span class="sub">${sub}</span></span></button>`;
    state = legStateHtml(on, isCur, leg) + (on ? "" : hideBtn);
  }
  let action;
  if (off) action = `<button type="button" class="legAct connect" data-leg-connect="${id}">Connect</button>`;
  else if (canDisconnect(leg))
    action = `<button type="button" class="legAct disconnect" data-leg-disconnect="${id}">Disconnect</button>`;
  else action = '<span class="legAct spacer" aria-hidden="true"></span>';
  return `${ROW_OPEN}${pick}<span class="legState">${state}</span>${action}</div>`;
}

/** Local models in the list's own sort order. Missing numbers sort as lowest. */
export function sortLocalModels(models, col, dir) {
  const mul = dir === "asc" ? 1 : -1;
  const rankStatus = (m) => (m.installed ? 2 : m.feasible ? 1 : 0);
  return [...models].sort((a, b) => {
    if (col === "model") return mul * String(a.label || "").localeCompare(String(b.label || ""));
    if (col === "params") {
      const av = numericParams(a);
      const bv = numericParams(b);
      if (av !== bv) return mul * (av - bv);
      return mul * ((a.aaScore ?? -1) - (b.aaScore ?? -1));
    }
    if (col === "aa") {
      const av = a.aaScore ?? -1;
      const bv = b.aaScore ?? -1;
      if (av !== bv) return mul * (av - bv);
      return mul * ((a.backrestScore ?? 0) - (b.backrestScore ?? 0));
    }
    if (col === "coding") {
      const av = a.codingScore ?? -1;
      const bv = b.codingScore ?? -1;
      if (av !== bv) return mul * (av - bv);
      return mul * ((a.aaScore ?? -1) - (b.aaScore ?? -1));
    }
    if (col === "hf") {
      const av = a.hfScore ?? -1;
      const bv = b.hfScore ?? -1;
      if (av !== bv) return mul * (av - bv);
      return mul * ((a.aaScore ?? -1) - (b.aaScore ?? -1));
    }
    if (col === "est") return mul * ((a.backrestScore ?? 0) - (b.backrestScore ?? 0));
    if (col === "vram") return mul * ((a.vramGb ?? 0) - (b.vramGb ?? 0));
    if (col === "disk") return mul * ((a.diskGb ?? 0) - (b.diskGb ?? 0));
    if (col === "status") return mul * (rankStatus(a) - rankStatus(b));
    return 0;
  });
}

/** A local model whose size is known and does not fit this device. A model with no published size is never too big. */
export function isTooBigLocal(m) {
  return m.feasible === false && m.sizeKnown !== false && !m.installed;
}

/** The Collapse idle toggle at the top of the Legs list. On, the idle legs and local models fold into one line below it. */
export function collapseChipHtml(on) {
  return (
    `<div class="legSortRow" role="group" aria-label="Legs view"><button type="button" class="legSortChip legHideChip${on ? " on" : ""}" ` +
    `data-collapse-idle aria-pressed="${on ? "true" : "false"}">Collapse idle</button></div>`
  );
}

/**
 * The sort choices that replace the old column headers, with the Hide too big and Disable no AA score toggles beside them.
 * The active sort shows its direction; each toggle shows whether it is on.
 */
export function localSortChipsHtml(col, dir, { hideTooBig = false, noScoreOff = false } = {}) {
  const chips = LOCAL_SORTS.map(([key, label]) => {
    const on = col === key;
    const arrow = on ? (dir === "asc" ? " ▲" : " ▼") : "";
    return `<button type="button" class="legSortChip${on ? " on" : ""}" data-local-sort="${key}">${label}${arrow}</button>`;
  }).join("");
  const toggle =
    `<button type="button" class="legSortChip legHideChip${hideTooBig ? " on" : ""}" data-hide-too-big ` +
    `aria-pressed="${hideTooBig ? "true" : "false"}">Hide too big</button>`;
  const noScore =
    `<button type="button" class="legSortChip legHideChip${noScoreOff ? " on" : ""}" data-no-score-off ` +
    `aria-pressed="${noScoreOff ? "true" : "false"}">Disable no AA score</button>`;
  return `<div class="legSortRow" role="group" aria-label="Sort and filter local models">${chips}${toggle}${noScore}</div>`;
}

export function localMetricsHeadHtml() {
  return (
    `<div class="legMetricsHead" aria-hidden="true">` +
    `<span>Params</span><span>AA</span><span>Coding</span><span>HF</span><span>Est</span><span>VRAM</span><span>Disk</span>` +
    `</div>`
  );
}

/**
 * One local model as one bar: status dot, name, badges and aligned fixed-width metric columns, the Installed tag, then Install, Uninstall or Too big.
 * Disable no AA score: while it is on, an uninstalled model with no AA score is dimmed, names its reason and has no action.
 */
export function localRowHtml(m, { noScoreOff = false } = {}) {
  const id = esc(m.id);
  const badges = [
    m.isBestFallback ? '<span class="tag legBadge">Best Fallback</span>' : "",
    m.installable === false
      ? '<span class="tag legBadge">Open weights</span>'
      : m.source === "huggingface"
        ? '<span class="tag legBadge">HF GGUF</span>'
        : "",
    m.retired ? '<span class="tag legBadge">Retired</span>' : "",
    m.uncensored ? `<span class="tag bad legBadge">${esc(m.uncensored)}</span>` : "",
  ].join("");
  // A size from a parameter count is an estimate, so it carries a ≈.
  const approx = m.sizeEstimated ? "≈ " : "";
  const cell = (lbl, val) =>
    `<span class="legCell"><span class="legCellK">${lbl} </span>${val}</span>`;
  const paramsTxt = esc(formatParamsLabel(m));
  const aaTxt = m.aaScore != null ? esc(m.aaScore) : "—";
  const codingTxt = m.codingScore != null ? esc(m.codingScore) : "—";
  const hfTxt = m.hfScore != null ? esc(m.hfScore) : "—";
  const estTxt = m.backrestScore != null ? esc(m.backrestScore) : "—";
  const vramTxt = m.vramGb != null ? `${approx}${esc(m.vramGb)} GB` : "—";
  const diskTxt = m.diskGb != null ? `${approx}${esc(m.diskGb)} GB` : "—";
  const stats =
    `<span class="sub legMetrics">` +
    cell("Params", paramsTxt) +
    cell("AA", aaTxt) +
    cell("Coding", codingTxt) +
    cell("HF", hfTxt) +
    cell("Est", estTxt) +
    cell("VRAM", vramTxt) +
    cell("Disk", diskTxt) +
    `</span>`;
  // A row with either AA score counts as scored, so the no-AA-score switch leaves it alone.
  const disabled = noScoreOff && !m.installed && m.aaScore == null && m.codingScore == null;
  const dot = `<span class="dot${m.installed ? " ok" : " bad"}"></span>`;
  let state = "";
  if (m.installed) state = '<span class="tag legOk">Installed ✓</span>';
  else if (disabled) state = '<span class="tag bad">No AA score</span>';
  const pick =
    `<div class="legPick">${dot}<span class="lbl"><b>${esc(m.label)}</b>${badges}${stats}</span></div>`;
  let action;
  if (m.installed) action = `<button type="button" class="legAct remove" data-uninstall-local="${id}">Uninstall</button>`;
  else if (disabled) action = '<span class="legAct spacer" aria-hidden="true"></span>';
  else if (m.installable === false) {
    // No install from Iris: say why, in the same slot. A build Ollama cannot pull links to its Hugging Face page instead.
    const why = m.sizeKnown === false ? "Size unknown" : !m.feasible ? "Too big" : "No install yet";
    if (m.feasible && m.build && (m.pull === "sharded" || m.pull === "no-tag")) {
      const label = m.pull === "sharded" ? "Sharded GGUF" : "No Ollama tag";
      const href = `https://huggingface.co/${esc(m.build.repo)}`;
      action = `<a class="legAct off" href="${href}" target="_blank" rel="noopener" title="Open this model on Hugging Face">${label} ↗</a>`;
    } else action = `<span class="legAct off">${why}</span>`;
  } else if (m.feasible) action = `<button type="button" class="legAct install" data-install-local="${id}">Install</button>`;
  else action = '<span class="legAct off">Too big</span>';
  return `${disabled ? ROW_OPEN_DISABLED : ROW_OPEN}${pick}<span class="legState">${state}</span>${action}</div>`;
}

/** The hidden legs from the saved text. Missing or broken storage, or an entry that is not text, counts as none. */
export function hiddenLegIdsFromStorage(raw) {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** The Show hidden legs toggle, with the count hidden; on, it reads Hide the hidden legs. */
export function showHiddenChipHtml(count, on) {
  const label = on ? "Hide the hidden legs" : `Show ${count} hidden`;
  return (
    `<div class="legSortRow" role="group" aria-label="Hidden legs"><button type="button" class="legSortChip legHideChip${on ? " on" : ""}" ` +
    `data-show-hidden aria-pressed="${on ? "true" : "false"}">${label}</button></div>`
  );
}

/** A hidden leg, listed only while Show hidden legs is on. Restore takes it off the hidden list; it stays disconnected until Connect. */
export function hiddenLegRowHtml(leg) {
  const id = esc(leg.id);
  return (
    `<div class="optRow legRow legRowHidden"><div class="legPick off"><span class="dot bad"></span><span class="lbl">${esc(leg.label || leg.id)}` +
    `<span class="sub">Hidden · disconnected in Iris · not used for routing</span></span></div><span class="legState"></span>` +
    `<button type="button" class="legAct connect" data-leg-restore="${id}">Restore</button></div>`
  );
}

/** The Cancel install button in the install window. It stops the pull for this model and nothing else. */
export function installCancelHtml(modelId) {
  return `<button type="button" class="legAct remove" data-cancel-install="${esc(modelId)}">Cancel install</button>`;
}

/**
 * The install window once the host answers the pull (local_model_install_done). The window stays open until the owner
 * closes it, so it must say how the pull ended, drop Cancel, and stop its timer. A Cancel pressed after the pull had
 * already ended gets "No install is running", which reads as finished, not as a cancel that is still pending.
 */
export function installFinishedView(msg) {
  const ok = !!msg?.ok;
  const status = String(msg?.message || (ok ? "Installed." : "Install failed."));
  let headline = "Install failed";
  if (ok) headline = "Installed";
  else if (/cancel/i.test(status)) headline = "Install cancelled";
  else if (/no install is running/i.test(status)) headline = "Install finished";
  return { headline, status, barPct: ok ? 100 : null, cancelShown: false, stopTimer: true };
}

/**
 * The whole Legs sheet body: every leg, then the local models, all in one list. Collapse idle, until Show, leaves out every
 * leg and local model that is neither connected nor installed, and puts one line in their place.
 */
export function legsListHtml({
  legs = [],
  localModels = [],
  autoMode = true,
  activeLeg = null,
  localSortCol = "aa",
  localSortDir = "desc",
  hideTooBig = false,
  noScoreOff = false,
  collapseIdle = false,
  showIdle = false,
  hiddenLegIds = [],
  showHidden = false,
  replitState = null,
  replitError = "",
} = {}) {
  const hiddenSet = new Set(hiddenLegIds);
  const hiddenLegs = legs.filter((leg) => hiddenSet.has(leg.id));
  const locals = Array.isArray(localModels) ? localModels : [];
  const visibleLegs = orderLegs(legs.filter((leg) => !hiddenSet.has(leg.id)));
  const folding = collapseIdle && !showIdle;
  const legsShown = folding ? visibleLegs.filter((leg) => legIsOn(leg)) : visibleLegs;
  const modelsShown = folding ? locals.filter((m) => m.installed) : locals;
  const idleLine = collapseIdle
    ? idleLineHtml(
        visibleLegs.filter((leg) => !legIsOn(leg)).length,
        locals.filter((m) => !m.installed).length,
        showIdle,
      )
    : "";
  const shownRows = legsShown
    .map(
      (leg) =>
        legRowHtml(leg, { autoMode, activeLeg, hideable: true }) +
        (leg.id === "replit" ? replitHandoffHtml(replitState, replitError) : ""),
    )
    .join("");
  const hiddenRows = showHidden ? orderLegs(hiddenLegs).map((leg) => hiddenLegRowHtml(leg)).join("") : "";
  const hiddenChip = hiddenLegs.length ? showHiddenChipHtml(hiddenLegs.length, showHidden) : "";
  const legRows = shownRows + hiddenRows + hiddenChip;
  const hidden = hideTooBig ? modelsShown.filter(isTooBigLocal).length : 0;
  const shown = hideTooBig ? modelsShown.filter((m) => !isTooBigLocal(m)) : modelsShown;
  const localHtml = locals.length
    ? `<div class="legGroupHead">Local models</div>` +
      localSortChipsHtml(localSortCol, localSortDir, { hideTooBig, noScoreOff }) +
      localMetricsHeadHtml() +
      (hidden ? `<div class="hint legHidden">${hidden} too big hidden</div>` : "") +
      `<div id="localModelProg" class="hint" hidden></div>` +
      sortLocalModels(shown, localSortCol, localSortDir)
        .map((m) => localRowHtml(m, { noScoreOff }))
        .join("")
    : "";
  const none = legRows || idleLine ? "" : "<p class='hint'>No legs</p>";
  return `<div class="legList">${collapseChipHtml(collapseIdle)}${idleLine}${legRows}${none}${localHtml}</div>`;
}
