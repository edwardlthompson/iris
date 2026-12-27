// The frontier ladder overlay (Sprint 28, row 35): every card from the ladder page on one full-screen chart.
// Opened from Settings. Android Back closes it first, then the sheet or the app as before (window.irisBack).
// The logic is in ladder-model.js; this file only draws it.
import { requestLiveLadderSnapshot } from "./ladder-live.js";
import { pickLadderSnapshot } from "./ladder-snapshot-pick.js";
import { exportFileName } from "./export-file-name.js";
import {
  byScore,
  detailLines,
  formatCost,
  ladderCards,
  routeState,
  servedVendors,
} from "./ladder-model.js";
import {
  BAND_COLOR,
  accessOf,
  applyFunding,
  frontierPath,
  hostOnlyLabels,
} from "./ladder-access.js";
import {
  AA_ONLY_CATEGORIES,
  EXPORT_TIMEOUT_MS,
  EXPORT_URL,
  bandForCost,
  buildCategoryCards,
  buildCursorbenchCards,
  chartFor,
  isFreeOnly,
  snapshotCovers,
} from "./ladder-build.js";
import { isImageCategory, legendBandsFor, topPerBand } from "./ladder-side-list.js";
import { closeButtonHtml } from "./close-button.js";
import { imageLadderCards } from "./image-ladder-data.js";
import {
  ROUTING_CSS,
  drawRoutingPng,
  routingChartHtml,
  routingPngLayout,
  tierLegendHtml,
} from "./ladder-routing-chart.js";
import { bindZoomCharts } from "./chart-zoom.js";
import { dotPopupPlacement } from "./ladder-dot-popup.js";

/** The category value for the routing chart: the host's routing order, not a benchmark feed. */
export const ROUTING_CATEGORY = "routing";

/** The popup's close icon: a cross in the text colour, so it shows on either theme. */
const POP_CLOSE = `<button type="button" class="lpopClose" data-pop-close aria-label="Close details"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>`;

const STYLE = `
.ladder{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;box-sizing:border-box;
  padding:max(10px,env(safe-area-inset-top)) 16px max(10px,env(safe-area-inset-bottom));
  background:var(--bg,#0b0f14);color:var(--fg,#e6edf3);}
.lhead{display:flex;align-items:center;gap:12px;padding:6px 0}
.lhead h2{margin:0;font-size:17px;flex:1}
.lswitch{display:flex;align-items:center;gap:6px;font-size:14px}
.lclose{min-height:44px;padding:0 14px;border-radius:10px;border:1px solid currentColor;background:transparent;color:inherit}
.ltoolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:2px 0 10px}
.lcat{display:flex;align-items:center;gap:8px;flex:1 1 220px;min-width:0}
.lcat select{flex:1 1 auto;min-width:0;min-height:40px}
.ltog{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:999px;border:1px solid rgba(128,128,128,.55);font-size:14px;cursor:pointer;user-select:none}
.ltog input{position:absolute;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}
.ltog:focus-within{outline:2px solid var(--accent,#2ea8ff);outline-offset:2px}
.ltog.on{background:var(--accent,#2ea8ff);border-color:transparent;color:#04121f;font-weight:600}
.lmenu{position:relative}
.lmenu>summary{list-style:none;display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border-radius:999px;border:1px solid rgba(128,128,128,.55);font-size:14px;cursor:pointer}
.lmenu>summary::-webkit-details-marker{display:none}
.lmenuBody{position:absolute;z-index:5;top:calc(100% + 6px);left:0;display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-width:min(300px,88vw);padding:12px;border-radius:12px;background:var(--panel,#252526);border:1px solid rgba(128,128,128,.5);box-shadow:0 8px 24px rgba(0,0,0,.45)}
.lmenu:not([open])>.lmenuBody{display:none}
.ladder.no-legend .llegend,.ladder.no-legend .llegend-bands{display:none}
.llegend{display:flex;flex-wrap:wrap;gap:10px;font-size:12px;opacity:.85;padding-bottom:8px}
.lkey{display:inline-flex;align-items:center;gap:4px}
.lkey i{width:10px;height:10px;border-radius:50%;display:inline-block}
.lbody{display:flex;gap:12px;flex:1 1 auto;min-height:42vh;min-width:0}
.lchart{position:relative;flex:1 1 54%;min-height:42vh;border:1px solid rgba(128,128,128,.35);border-radius:12px;overflow:hidden}
.llist{flex:0 0 min(420px,44%);max-width:46%;overflow-y:auto;border:1px solid rgba(128,128,128,.35);border-radius:12px;padding:8px 12px;background:rgba(255,255,255,.03);font-size:12px}
.llist h4{margin:8px 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;display:flex;align-items:center;gap:6px}
.llist h4:first-child{margin-top:0}
.llist h4 i{width:8px;height:8px;border-radius:50%;display:inline-block}
.lrow{display:flex;align-items:center;gap:6px;width:100%;text-align:left;padding:5px 7px;margin:3px 0;border-radius:6px;border:1px solid transparent;border-left:3px solid var(--band);background:rgba(255,255,255,.04);color:inherit;cursor:pointer;font-size:12px}
.lrow.not-routed{opacity:.45}
.lrow:hover{background:rgba(255,255,255,.1)}
.lshare{min-height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--line,#3c3c3c);background:var(--ctl,#2d2d2d);color:var(--text,#e6e6e6);font-size:13px;cursor:pointer}
.lrow .lrk{opacity:.65;font-weight:700;min-width:16px}
.lrow .lnm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lrow .lsc{font-variant-numeric:tabular-nums;font-weight:600;color:var(--band)}
.lunscored{margin:12px 0 4px;font-size:12px;font-weight:600;opacity:.7}
.llegend-bands{display:flex;flex-wrap:wrap;gap:10px;font-size:12px;opacity:.92;padding-bottom:6px}
.llegend-bands .lkey i{width:12px;height:10px;border-radius:3px;display:inline-block;opacity:.75}
@media (max-width: 720px){
  .ladder{overflow-y:auto;-webkit-overflow-scrolling:touch}
  .ladder>*{flex-shrink:0}
  .lhead{flex-wrap:wrap}
  .lbody{flex:0 0 auto;flex-direction:column;min-height:0}
  .lchart{flex:0 0 auto;height:min(58vh,460px);min-height:280px}
  .llist{flex:0 0 auto;max-width:none;max-height:none;overflow:visible}
  .lroute{flex:0 0 auto;min-height:0;overflow:visible}
  .ldetail{max-height:none}
}
.lcard{position:absolute;transform:translate(-50%,-50%);display:flex;align-items:center;gap:3px;padding:7px;
  background:none;border:0;color:inherit;cursor:pointer}
.ldot{width:10px;height:10px;border-radius:50%;background:var(--band);box-shadow:0 0 0 2px rgba(0,0,0,.45)}
.lcard.not-routed{opacity:.3}
.lkey-unfunded{display:inline-block;width:12px;height:12px;border-radius:50%;background:#9aa0a6;opacity:.35}
.lkey-full{display:inline-block;width:16px;border-top:2px dotted #9aa0a6;margin-right:4px;vertical-align:middle}
.lband-div{position:absolute;top:0;bottom:0;width:1px;border-left:1px dashed rgba(255,255,255,.28);pointer-events:none}
.lband-bg{position:absolute;top:0;bottom:0;opacity:.11;pointer-events:none}
.lgrid-x,.lgrid-y{position:absolute;background:rgba(160,175,195,.32)}
.lgrid-x{top:0;bottom:0;width:1px}
.lgrid-y{left:0;right:0;height:1px}
.ltick-x,.ltick-y{position:absolute;font-size:10px;opacity:.7}
.ltick-x{bottom:0;transform:translate(-50%,0)}
.ltick-y{left:2px;transform:translate(0,-50%)}
.lfrontLine{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.lfrontLine polyline.lmodel{fill:none;stroke-width:1.4;opacity:.68;vector-effect:non-scaling-stroke}
.ladder.no-lines .lfrontLine polyline.lmodel{display:none}
.lfrontLine polyline.lfrontPath{fill:none;stroke:#ff4d4f;stroke-width:1.4;stroke-dasharray:3 2;vector-effect:non-scaling-stroke}
.lfrontLine polyline.lfrontFull{fill:none;stroke:#9aa0a6;stroke-width:1.2;stroke-dasharray:1 3;vector-effect:non-scaling-stroke}
.lname.off{color:#9aa0a6}
.lswitch select{min-height:36px;background:var(--ctl,#2d2d2d);color:var(--text,#e6e6e6);border:1px solid var(--line,#3c3c3c);border-radius:8px;padding:0 8px}
.lswitch select option{background:var(--panel,#252526);color:var(--text,#e6e6e6)}
.lfront{font-size:10px;line-height:1}
.lname{display:none;font-size:10px;white-space:nowrap;background:rgba(0,0,0,.65);color:#fff;padding:1px 4px;border-radius:4px}
.ladder.names .lname{display:block}
.laxis-y{position:absolute;left:8px;top:6px;font-size:11px;opacity:.7}
.laxis-x{position:absolute;right:8px;bottom:6px;font-size:11px;opacity:.7}
.ldetail{flex:0 1 auto;max-height:34vh;overflow-y:auto;padding:8px 2px;font-size:13px}
.ldetail dl{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:6px 0 0}
.ldetail dt{opacity:.7}
.ldetail dd{margin:0}
.lpop{position:absolute;z-index:3;width:min(260px,70%);max-height:60%;display:flex;flex-direction:column;overflow:hidden;border-radius:10px;background:rgba(11,15,20,.96);border:1px solid rgba(128,128,128,.5);box-shadow:0 6px 22px rgba(0,0,0,.45);font-size:13px;line-height:1.35}
.lpop[hidden]{display:none}
.lpopBody{flex:1 1 auto;min-height:0;overflow-y:auto;padding:12px 46px 12px 12px}
.lpop dl{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:2px 10px;margin:6px 0 0}
.lpop dt{opacity:.7;overflow-wrap:anywhere}
.lpop dd{margin:0;min-width:0;overflow-wrap:anywhere}
.lpopClose{position:absolute;top:6px;right:6px;z-index:1;display:flex;align-items:center;justify-content:center;width:36px;height:36px;min-width:36px;min-height:36px;margin:0;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.14);color:inherit;cursor:pointer}
.lpopClose:active{background:rgba(255,255,255,.28)}
${ROUTING_CSS}`;

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/**
 * The overlay. `getLegs` is read at each open, so the route states are current. `doc` and `win` default to the page.
 */
export function createLadder({
  getLegs = () => [],
  getPoolModels = () => [],
  // The host's per-model list from the last status (each row carries remainingPct). It decides what is funded.
  getHostModels = () => [],
  getRoutingPlan = () => null,
  onSaveFile = null,
  doc = document,
  win = window,
} = {}) {
  // The CursorBench rows are a labelled reference only. The chart starts empty and fills from the AA ladder.
  const baseCards = byScore(ladderCards());
  let cards = [];
  /** Local models AA publishes no Intelligence Index for: listed beside the chart, never plotted. */
  let unscoredLocal = [];
  let root = null;
  let served = [];
  // The chart markup last drawn. A repaint with the same markup is skipped, so the zoom and an open popup survive a refresh.
  let drawnHtml = "";
  const PREFS_KEY = "iris.ladder.prefs";
  function readJson(key) {
    try {
      const raw = win.localStorage?.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  function writeJson(key, val) {
    try {
      win.localStorage?.setItem(key, JSON.stringify(val));
    } catch {}
  }
  const savedPrefs = readJson(PREFS_KEY) || {};
  /** Dots are always coloured by company; vertical chart regions are shaded by tier band. */
  let colourMode = "company";
  // The chart opens on the Artificial Analysis coding ladder. A saved CursorBench choice does not bring it back as the
  // default, since CursorBench is a reference only.
  let category =
    typeof savedPrefs.category === "string" && savedPrefs.category !== "cursorbench"
      ? savedPrefs.category
      : "aa_coding_agent";
  let showNames = savedPrefs.showNames === true;
  let showLines = savedPrefs.showLines !== false;
  /** The legend starts hidden on a phone, where it crowds the chart. A saved choice wins. */
  let showLegend =
    typeof savedPrefs.showLegend === "boolean"
      ? savedPrefs.showLegend
      : win.matchMedia?.("(max-width: 720px)")?.matches !== true;
  /** The routing list's Options dropdown: open or shut, kept across a redraw. */
  let menuOpen = false;
  /** The routing list's "Hide untested" filter: models with no AA score are hidden from the list. */
  let hideUntested = savedPrefs.hideUntested === true;
  /** The routing list's "Ladder rungs only" filter: show only frontier + top local models. */
  let frontierOnly = savedPrefs.frontierOnly === true;
  /**
   * True when the Routing menu opened the host's routing list. The Model Ladder's Routing option is the same category
   * but draws the AA Coding Agent chart with the host's funding, so it leaves this false.
   */
  let routingList = false;
  let dataDate = "";
  /** The bundled snapshot: every category's cards and chart geometry. Read once per page, so later taps never wait. */
  let snapshotP = null;
  function loadSnapshot() {
    if (!snapshotP) {
      const bundledP =
        typeof fetch === "function"
          ? fetch("./ladder-snapshot.json")
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null);
      // The host refreshes its copy hourly, while the bundled copy changes only at a build, so draw whichever is newer.
      snapshotP = Promise.all([bundledP, requestLiveLadderSnapshot()]).then(([bundled, live]) =>
        pickLadderSnapshot(bundled, live),
      );
    }
    return snapshotP;
  }
  /** The chart on screen: its cards and their geometry, from the snapshot, or built for a fallback. */
  let chart = null;
  /** True when neither the snapshot nor the live export has the category. */
  let unavailable = false;
  function localChartCards(catKey) {
    const plan = getRoutingPlan?.();
    const comps = Array.isArray(plan?.complications) ? plan.complications : [];
    const comp = comps.find((c) => c.category === catKey) || comps[0];
    const list = comp?.models || plan?.tiers?.find((t) => t.tier === "free")?.models || [];
    return list
      .filter((m) => m.leg === "ollama" && typeof m.aaScore === "number")
      .map((m) => ({
        name: String(m.label || "").replace(/^Local\s*·\s*/i, ""),
        score: m.aaScore,
        cost: 0.01,
        vendor: "Local",
        band: "Free",
        frontier: Boolean(m.frontier),
      }));
  }

  function setCards(list, isImage, catKey = "aa_coding_agent") {
    // The AA-tested local list plots only the models AA publishes an Intelligence Index for; the rest are listed.
    const localList = !isImage && catKey === "aa_local";
    unscoredLocal = localList ? list.filter((c) => c.indexed === false) : [];
    const plottable = localList ? list.filter((c) => c.indexed !== false) : list;
    // A card's band is read from its plotted cost, while local models stay in Free ($0 · Local).
    const base = isImage ? plottable : plottable.map((c) => ({ ...c, band: c.band === "Free" ? "Free" : bandForCost(c.cost) }));
    // The AA-only list is AA's own scores: the owner's Ollama models (with their routing scores) are not added to it.
    const extras = isImage || AA_ONLY_CATEGORIES.has(catKey) ? [] : localChartCards(catKey);
    const seen = new Set(base.map((c) => String(c.name || "").toLowerCase()));
    const merged = [...base, ...extras.filter((e) => !seen.has(e.name.toLowerCase()))];
    cards = merged;
    chart = chartFor(cards, { isImage });
  }
  // Start the snapshot download as the page opens, so the first category is ready when the user taps it.
  void loadSnapshot();
  function savePrefs() {
    writeJson(PREFS_KEY, { category, showNames, showLines, hideUntested, frontierOnly, showLegend });
  }

  function styleOnce() {
    if (doc.getElementById("ladderStyle")) return;
    const style = doc.createElement("style");
    style.id = "ladderStyle";
    style.textContent = STYLE;
    doc.head.appendChild(style);
  }

  /** The bands for the category on screen: the image bands for image categories, the LLM bands (+ Free when local models exist) otherwise. */
  const activeBands = () => legendBandsFor(cards, isImageCategory(readJson(PREFS_KEY)?.category ?? "coding"));

  function frontierByBand(plotted) {
    // Only bands that actually contain frontier models: if the frontier maxes out in Balanced, Expensive is omitted.
    return activeBands()
      .map((b) => ({
        band: b,
        picks: plotted
          .map((c, idx) => ({ c, idx }))
          .filter(({ c }) => c.frontier && c.band === b.name)
          .sort((a, z) => z.c.score - a.c.score),
      }))
      .filter((g) => g.picks.length > 0);
  }

  /** The cards with funding applied: unfunded ones dim, and the frontier is the funded models' own. */
  /** Categories with no routing overlay: the AA-only list and the image lists (benchmarks, not the owner's routes). */
  const unrouted = () => AA_ONLY_CATEGORIES.has(category) || isImageCategory(category);

  function fundedCards() {
    // The AA-only and image lists are not the owner's routing: no card is funded or dimmed on them.
    if (unrouted()) return cards.map((c) => ({ ...c, funded: null, fullFrontier: Boolean(c.frontier) }));
    return applyFunding(cards, getHostModels());
  }

  /** "routed" for a card that is funded (or, before the host reports, reachable now); otherwise "not-routed". */
  function stateOf(c) {
    if (unrouted()) return "routed";
    if (c.funded === null || c.funded === undefined) {
      return accessOf(c, getLegs(), getPoolModels()).served ? "routed" : routeState(c, served);
    }
    return c.funded ? "routed" : "not-routed";
  }

  /** The header both views share: title, category picker, toggles, Save PNG and close. */
  function headerHtml() {
    const isRouting = category === ROUTING_CATEGORY && routingList;
    return (
      `<div class="lhead"><h2>Model ladder</h2>` +
      `<button type="button" class="lshare" id="lShare" aria-label="Save PNG">Save PNG</button>` +
      `${closeButtonHtml({ cls: "lclose" })}</div>` +
      `<div class="ltoolbar"><label class="lswitch lcat">Category <select id="lCategory">` +
      [
        [
          "Artificial Analysis (Primary)",
          [
            [ROUTING_CATEGORY, "Routing ladder (what Iris routes to)"],
            ["aa_coding_agent", "AA Coding Agent (Primary)"],
            ["aa_frontiercode", "AA: FrontierCode-AA"],
            ["aa_terminal_bench", "AA: Terminal-Bench 4"],
            ["aa_terminal_bench_hard", "AA: Terminal-Bench Hard"],
            ["aa_hle_diamond", "AA: HLE Diamond"],
            ["aa_gpqa", "AA: GPQA"],
            ["aa_livecodebench", "AA: LiveCodeBench"],
            ["aa_scicode", "AA: SciCode"],
            ["aa_aime", "AA: AIME 2025"],
            ["aa_tau2", "AA: Tau2"],
          ],
        ],
        [
          "Independent Sources",
          [
            ["cursorbench", "CursorBench 4.0 (reference only)"],
            ["swebench", "SWE-bench Resolved"],
            ["aider", "Aider Polyglot"],
            ["toolathlon", "Toolathlon"],
            ["bfcl", "BFCL (Function Calling)"],
            ["taubench", "tau-bench (Sierra)"],
            ["matharena", "MathArena"],
            ["livebench_coding", "LiveBench: Coding"],
            ["livebench_agentic", "LiveBench: Agentic"],
            ["livebench_reasoning", "LiveBench: Reasoning"],
            ["designarena", "Design Arena"],
            ["lmarena_webdev", "LMArena WebDev"],
            ["kagi", "Kagi Accuracy"],
          ],
        ],
        [
          "Combined Specialty Views",
          [
            ["coding_agentic", "Coding + Agentic"],
            ["coding", "Coding"],
            ["overall", "Overall"],
            ["agentic", "Agentic"],
            ["reasoning", "Reasoning"],
            ["math", "Math"],
            ["knowledge", "Knowledge"],
            ["design", "Design"],
          ],
        ],
        [
          "Local Models",
          [["aa_local", "Local models (AA-tested)"]],
        ],
        [
          "Image Generators",
          [
            ["image_unrestricted", "Image Generator (Unrestricted)"],
            ["image_restricted", "Image Generator (Restricted / Safe)"],
            ["image_local", "Local image generators (ComfyUI)"],
            ["image_all", "Image Generator (All Models)"],
          ],
        ],
      ]
        .map(
          ([grp, opts]) =>
            `<optgroup label="${grp}">` +
            opts
              .map(
                ([val, lbl]) =>
                  `<option value="${val}"${val === category ? " selected" : ""}>${lbl}</option>`,
              )
              .join("") +
            `</optgroup>`,
        )
        .join("") +
      `</select></label>` +
      (isRouting ? "" : `<label class="ltog${showLegend ? " on" : ""}"><input type="checkbox" id="lLegend"${showLegend ? " checked" : ""}> Legend</label>`) +
      (isRouting ? "" : `<label class="ltog${showNames ? " on" : ""}"><input type="checkbox" id="lNames"${showNames ? " checked" : ""}> Names</label>`) +
      (isRouting ? "" : `<label class="ltog${showLines ? " on" : ""}"><input type="checkbox" id="lLines"${showLines ? " checked" : ""}> Lines</label>`) +
      (isRouting
        ? `<details class="lmenu" id="lMenu"${menuOpen ? " open" : ""}><summary>Options</summary>` +
          `<div class="lmenuBody"><label class="ltog${hideUntested ? " on" : ""}"><input type="checkbox" id="lHideUntested"${hideUntested ? " checked" : ""}> Hide untested</label>` +
          `<label class="ltog${frontierOnly ? " on" : ""}"><input type="checkbox" id="lFrontierOnly"${frontierOnly ? " checked" : ""}> Ladder rungs only</label>` +
          `${tierLegendHtml()}</div></details>`
        : "") +
      `</div>`
    );
  }

  /** The routing list: the host's plan as bars. It has no chart, so it never reads the chart's scales or points. */
  function routingMarkup() {
    const routingBody =
      routingChartHtml(getRoutingPlan(), { scoredOnly: hideUntested, legend: false, frontierOnly }) +
      `<div class="ldetail" id="lDetail" aria-live="polite">Routing order from your Iris host. Tiers are Free → Expensive. Source: Artificial Analysis</div>`;
    return headerHtml() + routingBody;
  }

  /** The benchmark chart view. Its scales, positions and colours come from the chart (the snapshot's, or built once for a fallback). */
  function benchmarkMarkup(mode = "company") {
    // The scales, positions and colours come from the chart (the snapshot's, or built once for a fallback).
    const { scales, points } = chart;
    const bands = activeBands();
    const view = fundedCards();
    const hosted = getHostModels();
    const fundedCount = view.filter((c) => c.funded === true).length;
    const notPlaced = hostOnlyLabels(cards, hosted);
    // Funding sits in the legend row, as chips like the other ladders' keys. The host's model names are never listed.
    const aaOnly = AA_ONLY_CATEGORIES.has(category);
    const isImg = isImageCategory(category);
    const fundingKeys = unrouted()
      ? aaOnly
        ? `<span class="lkey">AA Intelligence Index: Artificial Analysis, read ${esc(dataDate || "—")}</span>` +
          (unscoredLocal.length
            ? `<span class="lkey">${unscoredLocal.length} with no AA Intelligence Index, not plotted</span>`
            : "")
        : ""
      : view[0]?.funded === null
        ? `<span class="lkey">Waiting for your host's funded models</span>`
        : `<span class="lkey"><i class="lkey-unfunded"></i>Funded ${fundedCount} of ${view.length} (dimmed = not funded)</span>` +
          (notPlaced.length
            ? `<span class="lkey">${notPlaced.length} unscored, not plotted</span>`
            : "");

    // Tier band legend ordered left-to-right: Savings -> Balanced -> Expensive.
    const bandLegend = [...bands]
      .reverse()
      .map(
        (b) =>
          `<span class="lkey"><i style="background:${BAND_COLOR[b.name]}"></i>${b.name} (${b.range})</span>`,
      )
      .join("");
    const companyLegend = chart.legend.company
      .map((e) => `<span class="lkey"><i style="background:${e.colour}"></i>${esc(e.label)}</span>`)
      .join("");

    // The funding overlay (which cards are funded, and the frontier of the funded ones) is live; the places are not.
    const plotted = view.map((c, i) => ({
      ...c,
      left: points[i].left,
      top: points[i].top,
      colour: points[i].colour,
    }));
    const labeledModels = new Set();
    const dots = plotted
      .map((c, i) => {
        const state = stateOf(c);
        const baseName = String(c.name || "")
          .split(" · ")[0]
          .trim();
        const showLabel = !labeledModels.has(baseName);
        if (showLabel) labeledModels.add(baseName);
        const status = aaOnly
          ? "free, local"
          : isImg
            ? "benchmark score"
            : c.funded === null
              ? state === "routed"
                ? "reachable now"
                : "not reachable"
              : c.funded
                ? "funded"
                : "not funded";
        const label = `${c.name}, score ${c.score}%, ${formatCost(c.cost)} per task, ${status}`;
        return (
          `<button type="button" class="lcard ${state}" data-i="${i}" aria-label="${esc(label)}" ` +
          `style="left:${c.left}%;top:${c.top}%;--band:${c.colour.company}">` +
          `<span class="ldot"></span>${c.frontier ? '<span class="lfront" aria-hidden="true">◆</span>' : ""}` +
          `${showLabel ? `<span class="lname${state === "routed" ? "" : " off"}">${esc(baseName)}</span>` : ""}</button>`
        );
      })
      .join("");
    // Tier shading from the chart's own band geometry. Each card's tier comes from the same cost, so a dot always
    // sits in the shade of its tier.
    const grid = [
      ...scales.bands.map(
        (b) =>
          `<span class="lband-bg" style="left:${b.l}%;width:${Math.max(0, b.r - b.l)}%;background:${BAND_COLOR[b.name]}"></span>`,
      ),
      ...scales.cuts
        .filter(({ pos }) => pos > 0 && pos < 100)
        .map(({ pos }) => `<span class="lband-div" style="left:${pos}%"></span>`),
      ...scales.minorY.map(
        ({ pos }) => `<span class="lgrid-y minor" style="top:${pos}%;opacity:0.35"></span>`,
      ),
      ...scales.yTicks.map(
        ({ v, pos }) =>
          `<span class="lgrid-y" style="top:${pos}%"></span><span class="ltick-y" style="top:${pos}%">${v}%</span>`,
      ),
      ...scales.minorX.map(
        ({ pos }) => `<span class="lgrid-x minor" style="left:${pos}%;opacity:0.45"></span>`,
      ),
      ...scales.xTicks.map(
        ({ v, pos }) =>
          `<span class="lgrid-x" style="left:${pos}%"></span><span class="ltick-x" style="left:${pos}%">$${v}</span>`,
      ),
    ].join("");
    const line = frontierPath(plotted)
      .map((p) => `${p.left},${p.top}`)
      .join(" ");
    // The frontier across every plotted model, so the gap between it and the funded line is visible.
    const fullLine = frontierPath(plotted.map((c) => ({ ...c, frontier: c.fullFrontier })))
      .map((p) => `${p.left},${p.top}`)
      .join(" ");
    const modelLinesSvg = chart.curves
      .map(
        ({ colour, idx }) =>
          `<polyline class="lmodel" points="${idx.map((i) => `${plotted[i].left},${plotted[i].top}`).join(" ")}" style="stroke:${colour}"/>`,
      )
      .join("");

    // Right-side ranked ladder: all frontier models grouped by vertical tier band (higher bands omitted if frontier already maxed out).
    // The AA-only list ranks every plotted model, best first, under one Free band. The other lists show each band's frontier.
    const freeList = aaOnly || (isImg && isFreeOnly(plotted));
    const rankedRows = freeList
      ? `<h4 style="color:${BAND_COLOR.Free}"><i style="background:${BAND_COLOR.Free}"></i>Free ($0 · Local), best first</h4>` +
        plotted
          .map(
            (c, i) =>
              `<button type="button" class="lrow ${stateOf(c)}" data-i="${i}" style="--band:${BAND_COLOR.Free}">` +
              `<span class="lrk">${i + 1}.</span>` +
              `<span class="lnm">${esc(c.vendor)} · ${esc(c.name)}</span>` +
              `<span class="lsc">${aaOnly ? `AA ${c.score}` : `${c.score}%`}</span></button>`,
          )
          .join("") +
        (aaOnly && unscoredLocal.length
          ? `<h4 class="lunscored">No AA Intelligence Index (not plotted)</h4>` +
            unscoredLocal
              .map(
                (c) =>
                  `<div class="lrow not-routed" style="--band:${BAND_COLOR.Free}"><span class="lrk">–</span>` +
                  `<span class="lnm">${esc(c.vendor)} · ${esc(c.name)}</span>` +
                  `<span class="lsc">${c.benchAvg ?? "—"}% bench avg</span></div>`,
              )
              .join("")
          : "")
      : null;
    const ladderHtml =
      rankedRows ??
      (isImg ? topPerBand(plotted, bands, 4) : frontierByBand(plotted))
      .map(({ band: b, picks }) => {
        const rows = picks
          .map(({ c, idx }, r) => {
            return (
              `<button type="button" class="lrow ${stateOf(c)}" data-i="${idx}" style="--band:${BAND_COLOR[b.name]}">` +
              `<span class="lrk">${r + 1}.</span>` +
              `<span class="lnm">${esc(c.vendor)} · ${esc(c.name)}</span>` +
              `<span class="lsc">${c.score}%</span></button>`
            );
          })
          .join("");
        return `<h4 style="color:${BAND_COLOR[b.name]}"><i style="background:${BAND_COLOR[b.name]}"></i>${b.name} (${b.range})</h4>${rows}`;
      })
      .join("");


    return (
      headerHtml() +
      `<div class="llegend-bands">${bandLegend}</div>` +
          `<div class="llegend">${companyLegend}${
            unrouted()
              ? `<span class="lkey"><span class="lfront">◆</span> frontier</span>`
              : `<span class="lkey"><span class="lfront">◆</span> funded frontier</span>` +
                `<span class="lkey"><i class="lkey-full"></i>all-model frontier</span>`
          }${fundingKeys}</div>` +
          `<div class="lbody"><div class="lchart" data-zoom><div class="zoomStage">${grid}<svg class="lfrontLine" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">` +
          `${modelLinesSvg}<polyline class="lfrontFull" points="${fullLine}"/><polyline class="lfrontPath" points="${line}"/></svg>${dots}</div>` +
          `<span class="laxis-y">Score</span><span class="laxis-x">${freeList ? "Every model is free to run locally" : isImg ? "Cost per image (log)" : "Cost per task (log)"}</span><div class="lpop" id="lPop" hidden></div></div>` +
          `<aside class="llist" aria-label="${freeList ? "Every local model, best first" : "Top 4 providers per tier band"}">${ladderHtml}</aside></div>` +
          `<div class="ldetail" id="lDetail" aria-live="polite">Tap a dot for its details, or a row in the list. · ${esc(aaOnly ? "Local models (AA-tested)" : category[0].toUpperCase() + category.slice(1))}${dataDate ? ` (${esc(dataDate)})` : ""} · Source: LLMBenchmark.ai (CC BY 4.0)</div>`
    );
  }

  /** The category decides the view: the routing list or the benchmark chart. */
  function markup(mode = "company") {
    return category === ROUTING_CATEGORY && routingList ? routingMarkup() : benchmarkMarkup(mode);
  }

  /** A card's details: its name and rows. The panel under the chart and a dot's popup both show them. */
  function detailHtml(card) {
    // Once the host has reported, its funding replaces the vendor-level "Route" row.
    const hasFunding = card.funded === true || card.funded === false;
    const lines = detailLines(card, served).filter(([k]) => !(hasFunding && k === "Route"));
    if (hasFunding) lines.push(["Funding", card.funded ? "funded now" : "not funded"]);
    const rows = lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
    const provHtml =
      Array.isArray(card.provenance) && card.provenance.length
        ? card.provenance
            .map(
              (p) =>
                `<dt>${esc(p.label)}</dt><dd>${esc(p.score)}%${p.effort ? ` (${esc(p.effort)})` : ""}${p.date ? ` · ${esc(p.date)}` : ""}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">source ↗</a>` : ""}</dd>`,
            )
            .join("")
        : "";
    return `<strong>${esc(card.name)}</strong><dl>${rows}${provHtml}</dl>`;
  }

  function show(card) {
    const detail = root.querySelector("#lDetail");
    if (!detail) return;
    detail.innerHTML = detailHtml(card);
  }

  async function sharePng() {
    if (category === ROUTING_CATEGORY && routingList) return void sharePngRouting();
    // Native 4K 16:9 export (3840x2160) drawn in a crisp 1600x900 logical coordinate space (2.4x scale).
    const W = 1600;
    const H = 900;
    const SCALE = 2.4;
    const canvas = doc.createElement("canvas");
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(H * SCALE);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(SCALE, SCALE);

    // Background
    ctx.fillStyle = "#0b0f14";
    ctx.fillRect(0, 0, W, H);

    // Header
    const catLabel = category[0].toUpperCase() + category.slice(1);
    ctx.fillStyle = "#e6edf3";
    ctx.font = "bold 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(`Iris Model Ladder · ${catLabel}`, 32, 46);
    ctx.fillStyle = "#9aa0a6";
    ctx.font = "16px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `View: ${colourMode === "company" ? "Company" : "Tier"}${dataDate ? ` · Data: ${dataDate}` : ""} · Source: LLMBenchmark.ai (CC BY 4.0)`,
      32,
      74,
    );

    // Tier band legend (left-to-right: Savings -> Expensive) + Company legend
    let bx = 32;
    const by = 98;
    ctx.font = "13px system-ui, -apple-system, sans-serif";
    for (const b of [...activeBands()].reverse()) {
      ctx.save();
      ctx.fillStyle = BAND_COLOR[b.name];
      ctx.globalAlpha = 0.75;
      ctx.fillRect(bx, by - 10, 12, 10);
      ctx.restore();
      ctx.fillStyle = "#d0d7de";
      const lbl = `${b.name} (${b.range})`;
      ctx.fillText(lbl, bx + 16, by);
      bx += ctx.measureText(lbl).width + 32;
    }
    const legItems = chart.legend.company;
    let lx = 32;
    const ly = 118;
    for (const item of legItems) {
      ctx.fillStyle = item.colour;
      ctx.beginPath();
      ctx.arc(lx + 5, ly - 4, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d0d7de";
      ctx.fillText(item.label, lx + 15, ly);
      lx += ctx.measureText(item.label).width + 28;
      if (lx > W - 120) break;
    }

    // Chart box & right-side ladder box
    const cx = 32;
    const cy = 136;
    const cw = 1040;
    const ch = 728;
    const rx = cx + cw + 24;
    const rw = W - rx - 32;

    // Positions are percentages from the chart's precomputed scales.
    const { scales } = chart;
    const px = (pos) => cx + (pos / 100) * cw;
    const py = (pos) => cy + (pos / 100) * ch;

    ctx.strokeStyle = "rgba(160,175,195,0.4)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx, cy, cw, ch);

    // Shaded tier regions, from the same band geometry as the chart.
    for (const b of scales.bands) {
      ctx.save();
      ctx.fillStyle = BAND_COLOR[b.name];
      ctx.globalAlpha = 0.11;
      ctx.fillRect(px(b.l), cy, Math.max(0, px(b.r) - px(b.l)), ch);
      ctx.restore();
    }
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    for (const { pos } of scales.cuts.filter(({ pos }) => pos > 0 && pos < 100)) {
      ctx.beginPath();
      ctx.moveTo(px(pos), cy);
      ctx.lineTo(px(pos), cy + ch);
      ctx.stroke();
    }
    ctx.restore();

    // Minor grid
    ctx.strokeStyle = "rgba(160,175,195,0.16)";
    ctx.lineWidth = 1;
    for (const { pos } of scales.minorY) {
      ctx.beginPath();
      ctx.moveTo(cx, py(pos));
      ctx.lineTo(cx + cw, py(pos));
      ctx.stroke();
    }
    for (const { pos } of scales.minorX) {
      ctx.beginPath();
      ctx.moveTo(px(pos), cy);
      ctx.lineTo(px(pos), cy + ch);
      ctx.stroke();
    }

    // Major grid & ticks
    ctx.strokeStyle = "rgba(160,175,195,0.34)";
    ctx.fillStyle = "#9aa0a6";
    ctx.font = "13px system-ui, -apple-system, sans-serif";
    for (const { v, pos } of scales.yTicks) {
      const y = py(pos);
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx + cw, y);
      ctx.stroke();
      ctx.fillText(`${v}%`, cx + 6, y - 4);
    }
    for (const { v, pos } of scales.xTicks) {
      const x = px(pos);
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x, cy + ch);
      ctx.stroke();
      ctx.fillText(`$${v}`, x + 4, cy + ch - 8);
    }

    // Color-coded connecting lines (when Lines toggle is checked)
    const plotted = fundedCards().map((c, i) => ({
      ...c,
      left: chart.points[i].left,
      top: chart.points[i].top,
      colour: chart.points[i].colour,
    }));
    if (showLines) {
      for (const { colour, idx } of chart.curves) {
        const pts = idx.map((i) => plotted[i]);
        ctx.save();
        ctx.strokeStyle = colour;
        ctx.globalAlpha = 0.68;
        ctx.lineWidth = 2;
        ctx.beginPath();
        pts.forEach((p, i) => {
          const x = cx + (p.left / 100) * cw;
          const y = cy + (p.top / 100) * ch;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // Frontier polyline
    const fp = frontierPath(plotted);
    if (fp.length > 1) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "#ff4d4f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      fp.forEach((p, i) => {
        const x = cx + (p.left / 100) * cw;
        const y = cy + (p.top / 100) * ch;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Dots (+ 1 name per base model if toggled on)
    const showNames = root?.querySelector("#lNames")?.checked === true;
    const pngLabeled = new Set();
    for (const c of plotted) {
      const x = cx + (c.left / 100) * cw;
      const y = cy + (c.top / 100) * ch;
      const state = stateOf(c);
      ctx.save();
      ctx.globalAlpha = state === "routed" ? 1 : 0.3;
      ctx.fillStyle = c.colour[colourMode];
      ctx.beginPath();
      ctx.arc(x, y, c.frontier ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const baseName = String(c.name || "")
        .split(" · ")[0]
        .trim();
      if (showNames && !pngLabeled.has(baseName)) {
        pngLabeled.add(baseName);
        ctx.fillStyle = state === "routed" ? "#ffffff" : "#9aa0a6";
        ctx.font = "11px system-ui, -apple-system, sans-serif";
        ctx.fillText(baseName, x + 9, y + 4);
      }
      ctx.restore();
    }

    // Right-side ladder
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    ctx.fillRect(rx, cy, rw, ch);
    ctx.strokeStyle = "rgba(160,175,195,0.4)";
    ctx.strokeRect(rx, cy, rw, ch);
    let ry = cy + 28;
    for (const { band: b, picks } of frontierByBand(plotted)) {
      if (ry > cy + ch - 40) break;
      ctx.fillStyle = BAND_COLOR[b.name];
      ctx.font = "bold 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${b.name.toUpperCase()} (${b.range})`, rx + 14, ry);
      ry += 12;
      for (let i = 0; i < picks.length; i++) {
        if (ry > cy + ch - 34) break;
        const { c } = picks[i];
        const state = stateOf(c);
        ctx.save();
        ctx.globalAlpha = state === "routed" ? 1 : 0.45;
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.fillRect(rx + 12, ry, rw - 24, 30);
        ctx.fillStyle = BAND_COLOR[b.name];
        ctx.fillRect(rx + 12, ry, 4, 30);
        ctx.fillStyle = "#e6edf3";
        ctx.font = "13px system-ui, -apple-system, sans-serif";
        const label = `${i + 1}. ${c.vendor} · ${c.name}`.slice(0, 38);
        ctx.fillText(label, rx + 24, ry + 20);
        ctx.fillStyle = BAND_COLOR[b.name];
        ctx.font = "bold 13px system-ui, -apple-system, sans-serif";
        const scoreTxt = `${c.score}%`;
        ctx.fillText(scoreTxt, rx + rw - 18 - ctx.measureText(scoreTxt).width, ry + 20);
        ctx.restore();
        ry += 36;
      }
      ry += 18;
    }

    savePng(canvas, `iris-model-ladder-${category}.png`);
  }

  /** The routing ladder export: scored models only, in the router's order. Untested models never reach the PNG. */
  function sharePngRouting() {
    const SCALE = 2.4;
    const layout = routingPngLayout(getRoutingPlan(), { frontierOnly });
    const canvas = doc.createElement("canvas");
    canvas.width = Math.round(layout.width * SCALE);
    canvas.height = Math.round(layout.height * SCALE);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(SCALE, SCALE);
    drawRoutingPng(ctx, layout);
    savePng(canvas, "iris-routing-ladder.png");
  }

  /** Saves a finished PNG canvas: the Android folder picker, the Tauri Save As dialog, or a browser download. */
  function savePng(canvas, rawName) {
    const fileName = exportFileName(rawName);
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const detail = root?.querySelector("#lDetail");

      // 1. Android Capacitor native folder picker (ACTION_CREATE_DOCUMENT)
      const nativeSave = win.Capacitor?.Plugins?.IrisLink?.saveImage;
      if (typeof nativeSave === "function") {
        try {
          const dataUrl = canvas.toDataURL("image/png");
          const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
          const res = await nativeSave({ filename: fileName, base64 });
          if (detail) {
            detail.textContent = res?.saved ? `Saved 4K PNG (${fileName}).` : "Save cancelled.";
          }
          return;
        } catch (err) {
          if (detail) detail.textContent = `Save failed: ${err?.message || err}`;
          return;
        }
      }

      // 2. Tauri Desktop native Save As picker via host
      const isTauri = Boolean(
        win.__TAURI__ ||
        win.__TAURI_INTERNALS__ ||
        win.location?.hostname === "tauri.localhost" ||
        win.location?.protocol === "tauri:",
      );
      if (isTauri && typeof win.__TAURI_INTERNALS__?.invoke === "function") {
        try {
          const buf = await blob.arrayBuffer();
          let bin = "";
          const bytes = new Uint8Array(buf);
          for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
          const status = await win.__TAURI_INTERNALS__.invoke("save_file_dialog", {
            filename: fileName,
            base64: btoa(bin),
          });
          if (detail)
            detail.textContent =
              status === "cancelled" ? "Save cancelled." : `Saved 4K PNG (${fileName}).`;
        } catch (err) {
          // Show the failure in the chart's status line. Without this, a rejected invoke vanished silently.
          if (detail) detail.textContent = `Save failed: ${err?.message || err}`;
        }
        return;
      }
      if (isTauri && typeof onSaveFile === "function") {
        const buf = await blob.arrayBuffer();
        let bin = "";
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        onSaveFile({ filename: fileName, mime: "image/png", base64: btoa(bin) });
        if (detail) detail.textContent = `Opening Save As for ${fileName}…`;
        return;
      }

      // 3. Desktop / Chromium native Save As folder picker (showSaveFilePicker)
      if (typeof win.showSaveFilePicker === "function") {
        try {
          const handle = await win.showSaveFilePicker({
            suggestedName: fileName,
            types: [{ description: "PNG Image", accept: { "image/png": [".png"] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          if (detail) detail.textContent = `Saved 4K PNG (${handle.name || fileName}).`;
          return;
        } catch (err) {
          if (err?.name === "AbortError") {
            if (detail) detail.textContent = "Save cancelled.";
            return;
          }
        }
      }

      // 3. Fallback: browser download + clipboard
      const url = URL.createObjectURL(blob);
      const a = doc.createElement("a");
      a.href = url;
      a.download = fileName;
      a.style.display = "none";
      doc.body.appendChild(a);
      a.click();
      a.remove();
      if (detail) detail.textContent = `Downloaded 4K PNG (${fileName}).`;
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }, "image/png");
  }

  /** A dot's information popup: its details over the chart, placed beside the dot. The panel below the chart is not touched. */
  function showDot(dot, card) {
    const pop = root.querySelector("#lPop");
    const chart = root.querySelector(".lchart");
    if (!pop || !chart || !card) return;
    pop.innerHTML = `<div class="lpopBody">${detailHtml(card)}</div>${POP_CLOSE}`;
    pop.hidden = false;
    // Measure at the natural size: a cap left from an earlier dot would shorten the popup.
    pop.style.maxHeight = "";
    const box = chart.getBoundingClientRect();
    const at = dot.getBoundingClientRect();
    const spot = dotPopupPlacement(
      { left: at.left - box.left, top: at.top - box.top, width: at.width, height: at.height },
      { width: box.width, height: box.height },
      { width: pop.offsetWidth, height: pop.offsetHeight },
    );
    pop.style.left = `${spot.left}px`;
    pop.style.top = `${spot.top}px`;
    pop.style.maxHeight = `${spot.maxHeight}px`;
  }

  /** Closes the dot popup. Also called when the chart moves, since the dots have moved under it. */
  function hidePop() {
    const pop = root?.querySelector("#lPop");
    if (pop) pop.hidden = true;
  }

  function onClick(ev) {
    // A tap outside the Options dropdown closes it.
    const menu = root.querySelector("#lMenu");
    if (menu?.open && !ev.target.closest("#lMenu")) menu.open = false;
    if (ev.target.closest("[data-close]")) return close();
    if (ev.target.closest("#lShare")) return void sharePng();
    if (ev.target.closest("[data-pop-close]")) return hidePop();
    if (ev.target.closest("#lPop")) return;
    // Only a dot opens the popup. A list row keeps its old behaviour: it fills the details panel.
    const dot = ev.target.closest(".lcard[data-i]");
    if (dot) return showDot(dot, fundedCards()[Number(dot.dataset.i)]);
    // Any other tap, on an empty part of the chart or on a list row, closes the popup.
    hidePop();
    const row = ev.target.closest("[data-i]");
    if (row) show(fundedCards()[Number(row.dataset.i)]);
  }

  function repaint() {
    if (!root) return;
    if (!cards.length && !(category === ROUTING_CATEGORY && routingList)) {
      // Until the AA ladder loads, the chart says so. It never draws CursorBench rows in its place.
      const message = unavailable
        ? "The benchmark scores aren't available right now. Try again later."
        : "Loading the Artificial Analysis ladder…";
      drawnHtml = "";
      root.innerHTML = `<div class="lhead"><h2>Model ladder</h2>${closeButtonHtml({ cls: "lclose" })}</div><div class="ldetail">${esc(message)}</div>`;
      return;
    }
    const html = markup(colourMode);
    // A status refresh that changes nothing on the chart leaves it alone: a redraw would reset the zoom and close the popup.
    if (html !== drawnHtml) {
      drawnHtml = html;
      root.innerHTML = html;
      bindZoomCharts(root);
    }
    root.classList.toggle("names", showNames);
    root.classList.toggle("no-lines", !showLines);
    root.classList.toggle("no-legend", !showLegend);
  }

  /** Opens the chart. `opts.category` starts it on that category (the Routing ladder menu item uses ROUTING_CATEGORY). */
  function open(opts = {}) {
    if (root) return;
    if (typeof opts.category === "string") category = opts.category;
    // Only the Routing menu item opens the routing list. Any other open (the Model Ladder button, or a saved Routing
    // category) draws the benchmark chart, so a list left open earlier must not carry over.
    routingList = opts.category === ROUTING_CATEGORY;
    served = servedVendors(getLegs(), getPoolModels());
    styleOnce();
    drawnHtml = "";
    root = doc.createElement("div");
    root.className = "ladder";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Model ladder");
    doc.body.appendChild(root);
    root.addEventListener("click", onClick);
    root.addEventListener("chartmove", hidePop);
    // The Options dropdown keeps its open state through a redraw, so its own toggle is followed here.
    root.addEventListener(
      "toggle",
      (ev) => {
        if (ev.target?.id === "lMenu") menuOpen = ev.target.open === true;
      },
      true,
    );
    // One delegated listener, so the colour switch can repaint the chart without losing the names toggle.
    // Loads one category. The bundled snapshot covers every category and carries its chart, so the normal path reads it
    // and makes no network call. The live export is only a fallback for a category the snapshot lacks, with a timeout.
    async function fetchExport() {
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), EXPORT_TIMEOUT_MS) : null;
      try {
        const res = await fetch(EXPORT_URL, ctrl ? { signal: ctrl.signal } : undefined);
        if (!res.ok) return null;
        return (await res.json())?.dataset ?? null;
      } catch {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    async function loadCategory(requested) {
      category = requested;
      if (requested !== ROUTING_CATEGORY) routingList = false;
      savePrefs();
      // The Routing menu's list is the host's plan, already in AA order. Nothing to load.
      if (requested === ROUTING_CATEGORY && routingList) {
        repaint();
        return;
      }
      if (String(requested).startsWith("image_")) {
        setCards(imageLadderCards(requested), true);
        dataDate = "2026-12-06";
        repaint();
        return;
      }
      // The Routing option charts the AA Coding Agent scores the router orders by, with the host's funding applied.
      const source = requested === ROUTING_CATEGORY ? "aa_coding_agent" : requested;
      unavailable = false;
      const snapshot = await loadSnapshot();
      // The user may have moved on to another category while this one loaded.
      if (category !== requested) return;
      if (snapshotCovers(snapshot, source)) {
        dataDate = snapshot.dataDate || "";
        setCards(snapshot.byCategory[source], false, source);
        repaint();
        return;
      }
      if (root) {
        drawnHtml = "";
        root.innerHTML = `<div class="lhead"><h2>Model ladder</h2>${closeButtonHtml({ cls: "lclose" })}</div><div class="ldetail">Loading ${esc(source)} benchmarks…</div>`;
      }
      const ds = await fetchExport();
      if (category !== requested) return;
      if (ds) {
        dataDate = String(ds.generatedAt || "").slice(0, 10);
        const list =
          source === "cursorbench"
            ? buildCursorbenchCards(ds, baseCards)
            : buildCategoryCards(ds, source, { dataDate });
        setCards(list, false, source);
      } else {
        cards = [];
        chart = null;
        unavailable = true;
      }
      repaint();
    }
    // Load the saved category, from the snapshot.
    void loadCategory(category);
    root.addEventListener("change", (ev) => {
      // A switch's chip follows its box, so a redraw and a tap agree on what is on.
      if (["lLegend", "lNames", "lLines"].includes(ev.target.id)) {
        ev.target.closest?.("label")?.classList.toggle("on", ev.target.checked === true);
      }
      if (ev.target.id === "lLegend") {
        showLegend = ev.target.checked === true;
        savePrefs();
        root.classList.toggle("no-legend", !showLegend);
      }
      if (ev.target.id === "lNames") {
        showNames = ev.target.checked;
        savePrefs();
        root.classList.toggle("names", showNames);
      }
      if (ev.target.id === "lLines") {
        showLines = ev.target.checked;
        savePrefs();
        root.classList.toggle("no-lines", !showLines);
      }
      if (ev.target.id === "lHideUntested") {
        hideUntested = ev.target.checked;
        savePrefs();
        repaint();
      }
      if (ev.target.id === "lFrontierOnly") {
        frontierOnly = ev.target.checked;
        savePrefs();
        repaint();
      }
      if (ev.target.id === "lCategory") void loadCategory(ev.target.value);
      if (ev.target.id === "lColour") {
        colourMode = ev.target.value === "company" ? "company" : "tier";
        savePrefs();
        repaint();
      }
    });
    root.querySelector("[data-close]")?.focus();
  }

  function close() {
    if (!root) return;
    root.remove();
    root = null;
    menuOpen = false;
  }

  // Escape and Mouse Back button (button 3) close the overlay on the desktop app.
  doc.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && root) close();
  });
  win.addEventListener("mouseup", (ev) => {
    if (ev.button === 3 && root) {
      ev.preventDefault();
      close();
    }
  });

  // Android Back closes the overlay first. With it closed, the previous handler answers as before.
  const previousBack = win.irisBack;
  win.irisBack = () => {
    if (!root) return previousBack ? previousBack() : false;
    close();
    return true;
  };

  /** Recomputes which vendors are served, and repaints, when a status that changes them arrives while the chart is open. */
  function refresh() {
    if (!root) return;
    served = servedVendors(getLegs(), getPoolModels());
    repaint();
  }

  return { open, close, refresh, isOpen: () => root !== null };
}
