// The frontier ladder overlay (Sprint 28, row 35): every card from the ladder page on one full-screen chart.
// Opened from Settings. Android Back closes it first, then the sheet or the app as before (window.irisBack).
// The logic is in ladder-model.js; this file only draws it.
import {
  COST_TICKS,
  SCORE_TICKS,
  byScore,
  chartPlace,
  detailLines,
  formatCost,
  ladderCards,
  routeState,
  servedVendors,
} from "./ladder-model.js";
import { BAND_COLOR, accessOf, cardColour, frontierPath, legendFor, vendorColour } from "./ladder-access.js";
import { closeButtonHtml } from "./close-button.js";
import { imageLadderCards } from "./image-ladder-data.js";

const STYLE = `
.ladder{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;box-sizing:border-box;
  padding:max(10px,env(safe-area-inset-top)) 16px max(10px,env(safe-area-inset-bottom));
  background:var(--bg,#0b0f14);color:var(--fg,#e6edf3);}
.lhead{display:flex;align-items:center;gap:12px;padding:6px 0}
.lhead h2{margin:0;font-size:17px;flex:1}
.lswitch{display:flex;align-items:center;gap:6px;font-size:14px}
.lclose{min-height:44px;padding:0 14px;border-radius:10px;border:1px solid currentColor;background:transparent;color:inherit}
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
.lband-div{position:absolute;top:0;bottom:0;width:1px;border-left:1px dashed rgba(255,255,255,.28);pointer-events:none}
.lband-bg{position:absolute;top:0;bottom:0;opacity:.11;pointer-events:none}
.llegend-bands{display:flex;flex-wrap:wrap;gap:10px;font-size:12px;opacity:.92;padding-bottom:6px}
.llegend-bands .lkey i{width:12px;height:10px;border-radius:3px;display:inline-block;opacity:.75}
@media (max-width: 720px){.lbody{flex-direction:column}.llist{flex:0 1 auto;max-width:none;max-height:28vh}}
.lcard{position:absolute;transform:translate(-50%,-50%);display:flex;align-items:center;gap:3px;padding:7px;
  background:none;border:0;color:inherit;cursor:pointer}
.ldot{width:10px;height:10px;border-radius:50%;background:var(--band);box-shadow:0 0 0 2px rgba(0,0,0,.45)}
.lcard.not-routed{opacity:.65}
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
`;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The overlay. `getLegs` is read at each open, so the route states are current. `doc` and `win` default to the page.
 */
export function createLadder({ getLegs = () => [], getPoolModels = () => [], onSaveFile = null, doc = document, win = window } = {}) {
  // The CursorBench rows are a labelled reference only. The chart starts empty and fills from the AA ladder.
  const baseCards = byScore(ladderCards());
  let cards = [];
  let root = null;
  let served = [];
  const PREFS_KEY = "iris.ladder.prefs";
  const CACHE_KEY = "iris.ladder.cache.v2";
  const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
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
  /** Dots are always coloured by company; vertical chart regions are shaded by performance band. */
  let colourMode = "company";
  // The chart opens on the Artificial Analysis coding ladder. A saved CursorBench choice does not bring it back as the
  // default, since CursorBench is a reference only.
  let category =
    typeof savedPrefs.category === "string" && savedPrefs.category !== "cursorbench"
      ? savedPrefs.category
      : "aa_coding_agent";
  let showNames = savedPrefs.showNames === true;
  let showLines = savedPrefs.showLines !== false;
  let dataDate = "";
  /** Warm in-memory cache so opening the ladder and switching any of the 31 categories is instant (0ms). */
  let memCache = readJson(CACHE_KEY);
  // Preload bundled snapshot into RAM immediately at app boot (before the user even opens the ladder).
  if (!memCache && typeof fetch === "function") {
    void fetch("./ladder-snapshot.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((snap) => {
        if (snap && snap.byCategory) {
          memCache = snap;
          dataDate = snap.dataDate || dataDate;
        }
      })
      .catch(() => {});
  }
  function savePrefs() {
    writeJson(PREFS_KEY, { category, showNames, showLines });
  }

  function styleOnce() {
    if (doc.getElementById("ladderStyle")) return;
    const style = doc.createElement("style");
    style.id = "ladderStyle";
    style.textContent = STYLE;
    doc.head.appendChild(style);
  }

  const LLM_BAND_DEFS = [
    { name: "Max", range: "$5.00+", min: 5, max: Infinity },
    { name: "Performance", range: "$3.50–$5.00", min: 3.5, max: 5 },
    { name: "Balanced", range: "$1.50–$3.50", min: 1.5, max: 3.5 },
    { name: "Savings", range: "<$1.50", min: 0, max: 1.5 },
  ];
  const IMAGE_BAND_DEFS = [
    { name: "Max", range: "$0.15+", min: 0.15, max: Infinity },
    { name: "Performance", range: "$0.06–$0.15", min: 0.06, max: 0.15 },
    { name: "Balanced", range: "$0.02–$0.06", min: 0.02, max: 0.06 },
    { name: "Savings", range: "<$0.02", min: 0, max: 0.02 },
  ];
  const activeBands = () => {
    const cat = readJson(PREFS_KEY)?.category ?? "coding";
    return String(cat).startsWith("image_") ? IMAGE_BAND_DEFS : LLM_BAND_DEFS;
  };

  function computeScales(list) {
    const isImage = String(readJson(PREFS_KEY)?.category ?? "").startsWith("image_");
    const rawMaxScore = Math.max(100, ...list.map((c) => Number(c.score) || 0));
    const scoreCeil = Math.max(100, Math.ceil(rawMaxScore / 25) * 25);
    const yMax = scoreCeil;
    const yAt = (s) => {
      const clamped = Math.max(0, Math.min(yMax, Number(s) || 0));
      return Math.max(0, Math.min(100, ((yMax - clamped) / yMax) * 100));
    };
    const scoreTicks = [];
    const minorScores = [];
    for (let s = 0; s <= scoreCeil; s += 25) scoreTicks.push(s);
    for (let s = 10; s < scoreCeil; s += 10) {
      if (s % 25 !== 0) minorScores.push(s);
    }

    const topCost = Math.max(isImage ? 0.05 : 1, ...list.map((c) => Number(c.cost) || 0));
    const minVal = isImage ? 0.005 : 0.01;
    const minExp = Math.log10(minVal);
    const maxExp = Math.log10(topCost * 1.08);
    const costTicks = [];
    const minorCosts = [];
    for (let e = Math.floor(minExp); e <= Math.ceil(maxExp); e++) {
      const base = Math.pow(10, e);
      if (base >= minVal && base <= topCost * 1.08) costTicks.push(base);
      for (let m = 2; m <= 9; m++) {
        const v = Number((base * m).toPrecision(2));
        if (v > minVal && v <= topCost * 1.08) minorCosts.push(v);
      }
    }
    const xAt = (cost) => {
      const v = Math.max(minVal, Math.min(topCost * 1.08, Number(cost) || minVal));
      return Math.max(0, Math.min(100, ((Math.log10(v) - minExp) / (maxExp - minExp)) * 100));
    };
    return { yAt, xAt, scoreTicks, minorScores, costTicks, minorCosts, scoreCeil, topCost };
  }

  function modelCurves(plotted) {
    // Group by base model name (connects effort levels); if a category has 1 point per model, connect each provider's models by cost.
    const byModel = new Map();
    for (const c of plotted) {
      const base = String(c.name || "").split(" · ")[0].trim();
      const arr = byModel.get(base) || [];
      arr.push(c);
      byModel.set(base, arr);
    }
    const modelGroups = [...byModel.entries()].filter(([, pts]) => pts.length >= 2);
    const source =
      modelGroups.length > 0
        ? modelGroups
        : [...plotted.reduce((m, c) => {
            const arr = m.get(c.vendor) || [];
            arr.push(c);
            m.set(c.vendor, arr);
            return m;
          }, new Map()).entries()].filter(([, pts]) => pts.length >= 2);
    return source.map(([base, pts]) => {
      const sorted = [...pts].sort((a, b) => a.cost - b.cost || a.score - b.score);
      return { base, colour: vendorColour(sorted[0].vendor, plotted), pts: sorted };
    });
  }

  function frontierByBand(plotted) {
    // Only bands that actually contain frontier models: if the frontier maxes out in Balanced, Performance & Max are omitted.
    return activeBands().map((b) => ({
      band: b,
      picks: plotted
        .map((c, idx) => ({ c, idx }))
        .filter(({ c }) => c.frontier && c.band === b.name)
        .sort((a, z) => z.c.score - a.c.score),
    })).filter((g) => g.picks.length > 0);
  }

  function markup(mode = "company") {
    const { yAt, xAt, scoreTicks, minorScores, costTicks, minorCosts, topCost } = computeScales(cards);
    const bands = activeBands();

    // Performance band legend ordered left-to-right: Savings -> Balanced -> Performance -> Max.
    const bandLegend = [...bands]
      .reverse()
      .map(
        (b) => `<span class="lkey"><i style="background:${BAND_COLOR[b.name]}"></i>${b.name} (${b.range})</span>`,
      )
      .join("");
    const companyLegend = legendFor(cards, "company")
      .map((e) => `<span class="lkey"><i style="background:${e.colour}"></i>${esc(e.label)}</span>`)
      .join("");

    const plotted = cards.map((c) => ({ ...c, left: xAt(c.cost), top: yAt(c.score) }));
    const labeledModels = new Set();
    const dots = plotted
      .map((c, i) => {
        const access = accessOf(c, getLegs(), getPoolModels());
        const state = access.served ? "routed" : routeState(c, served);
        const baseName = String(c.name || "").split(" · ")[0].trim();
        const showLabel = !labeledModels.has(baseName);
        if (showLabel) labeledModels.add(baseName);
        const label = `${c.name}, score ${c.score}%, ${formatCost(c.cost)} per task, ${state === "routed" ? "ready now" : "not routed"}`;
        return (
          `<button type="button" class="lcard ${state}" data-i="${i}" aria-label="${esc(label)}" ` +
          `style="left:${c.left}%;top:${c.top}%;--band:${cardColour(c, "company", plotted)}">` +
          `<span class="ldot"></span>${c.frontier ? '<span class="lfront" aria-hidden="true">◆</span>' : ""}` +
          `${showLabel ? `<span class="lname${access.served ? "" : " off"}">${esc(baseName)}</span>` : ""}</button>`
        );
      })
      .join("");
    const [bMax, bPerf, bBal, bSav] = bands;
    const cuts = [bBal.min, bPerf.min, bMax.min];
    const bandRegions = [
      { name: bSav.name, l: 0, r: xAt(bSav.max) },
      { name: bBal.name, l: xAt(bBal.min), r: xAt(bBal.max) },
      { name: bPerf.name, l: xAt(bPerf.min), r: xAt(bPerf.max) },
      { name: bMax.name, l: xAt(bMax.min), r: 100 },
    ]
      .filter((b) => b.r > b.l)
      .map(
        (b) =>
          `<span class="lband-bg" style="left:${b.l}%;width:${Math.max(0, b.r - b.l)}%;background:${BAND_COLOR[b.name]}"></span>`,
      );
    const bandDividers = cuts
      .filter((c) => c < topCost)
      .map((c) => `<span class="lband-div" style="left:${xAt(c)}%"></span>`);
    const grid = [
      ...bandRegions,
      ...minorScores.map((s) => `<span class="lgrid-y minor" style="top:${yAt(s)}%;opacity:0.35"></span>`),
      ...scoreTicks.map((s) => `<span class="lgrid-y" style="top:${yAt(s)}%"></span><span class="ltick-y" style="top:${yAt(s)}%">${s}%</span>`),
      ...minorCosts.map((c) => `<span class="lgrid-x minor" style="left:${xAt(c)}%;opacity:0.45"></span>`),
      ...costTicks.map((c) => `<span class="lgrid-x" style="left:${xAt(c)}%"></span><span class="ltick-x" style="left:${xAt(c)}%">$${c}</span>`),
      ...bandDividers,
    ].join("");
    const line = frontierPath(plotted).map((p) => `${p.left},${p.top}`).join(" ");
    const modelLinesSvg = modelCurves(plotted)
      .map(
        ({ colour, pts }) =>
          `<polyline class="lmodel" points="${pts.map((p) => `${p.left},${p.top}`).join(" ")}" style="stroke:${colour}"/>`,
      )
      .join("");

    // Right-side ranked ladder: all frontier models grouped by vertical performance band (higher bands omitted if frontier already maxed out).
    const ladderHtml = frontierByBand(plotted)
      .map(({ band: b, picks }) => {
        const rows = picks
          .map(({ c, idx }, r) => {
            const state = accessOf(c, getLegs(), getPoolModels()).served ? "routed" : routeState(c, served);
            return (
              `<button type="button" class="lrow ${state}" data-i="${idx}" style="--band:${BAND_COLOR[b.name]}">` +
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
      `<div class="lhead"><h2>Model ladder</h2>` +
      `<label class="lswitch">Category <select id="lCategory">` +
      [
        [
          "Artificial Analysis (Primary)",
          [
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
          "Image Generators",
          [
            ["image_unrestricted", "Image Generator (Unrestricted)"],
            ["image_restricted", "Image Generator (Restricted / Safe)"],
            ["image_local", "Image Generator (Local / ComfyUI)"],
            ["image_all", "Image Generator (All Models)"],
          ],
        ],
      ]
        .map(
          ([grp, opts]) =>
            `<optgroup label="${grp}">` +
            opts
              .map(([val, lbl]) => `<option value="${val}"${val === category ? " selected" : ""}>${lbl}</option>`)
              .join("") +
            `</optgroup>`,
        )
        .join("") +
      `</select></label>` +
      `<label class="lswitch"><input type="checkbox" id="lNames"${showNames ? " checked" : ""}> Names</label>` +
      `<label class="lswitch"><input type="checkbox" id="lLines"${showLines ? " checked" : ""}> Lines</label>` +
      `<button type="button" class="lshare" id="lShare" aria-label="Save PNG">Save PNG</button>` +
      `${closeButtonHtml({ cls: "lclose" })}</div>` +
      `<div class="llegend-bands">${bandLegend}</div>` +
      `<div class="llegend">${companyLegend}<span class="lkey"><span class="lfront">◆</span> frontier</span></div>` +
      `<div class="lbody"><div class="lchart">${grid}<svg class="lfrontLine" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">` +
      `${modelLinesSvg}<polyline class="lfrontPath" points="${line}"/></svg><span class="laxis-y">Score</span><span class="laxis-x">Cost per task (log)</span>${dots}</div>` +
      `<aside class="llist" aria-label="Top 4 providers per performance band">${ladderHtml}</aside></div>` +
      `<div class="ldetail" id="lDetail" aria-live="polite">Tap a dot or row to see its details. · ${esc(category[0].toUpperCase() + category.slice(1))}${dataDate ? ` (${esc(dataDate)})` : ""} · Source: LLMBenchmark.ai (CC BY 4.0)</div>`
    );
  }

  function show(card) {
    const detail = root.querySelector("#lDetail");
    if (!detail) return;
    const rows = detailLines(card, served)
      .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
      .join("");
    const provHtml = Array.isArray(card.provenance) && card.provenance.length
      ? card.provenance
          .map(
            (p) =>
              `<dt>${esc(p.label)}</dt><dd>${esc(p.score)}%${p.effort ? ` (${esc(p.effort)})` : ""}${p.date ? ` · ${esc(p.date)}` : ""}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">source ↗</a>` : ""}</dd>`,
          )
          .join("")
      : "";
    detail.innerHTML = `<strong>${esc(card.name)}</strong><dl>${rows}${provHtml}</dl>`;
  }

  async function sharePng() {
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
      `View: ${colourMode === "company" ? "Company" : "Performance"}${dataDate ? ` · Data: ${dataDate}` : ""} · Source: LLMBenchmark.ai (CC BY 4.0)`,
      32,
      74,
    );

    // Performance band legend (left-to-right: Savings -> Max) + Company legend
    let bx = 32;
    const by = 98;
    ctx.font = "13px system-ui, -apple-system, sans-serif";
    for (const b of [...BAND_DEFS].reverse()) {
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
    const legItems = legendFor(cards, "company");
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

    const { yAt, xAt, scoreTicks, minorScores, costTicks, minorCosts } = computeScales(cards);
    const px = (cost) => cx + (xAt(cost) / 100) * cw;
    const py = (score) => cy + (yAt(score) / 100) * ch;

    // Shaded vertical performance band regions
    const pngRegions = [
      { name: "Savings", x0: cx, x1: px(1.5) },
      { name: "Balanced", x0: px(1.5), x1: px(3.5) },
      { name: "Performance", x0: px(3.5), x1: px(5) },
      { name: "Max", x0: px(5), x1: cx + cw },
    ];
    for (const r of pngRegions) {
      ctx.save();
      ctx.fillStyle = BAND_COLOR[r.name];
      ctx.globalAlpha = 0.11;
      ctx.fillRect(r.x0, cy, Math.max(0, r.x1 - r.x0), ch);
      ctx.restore();
    }

    ctx.strokeStyle = "rgba(160,175,195,0.4)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx, cy, cw, ch);

    // Minor grid
    ctx.strokeStyle = "rgba(160,175,195,0.16)";
    ctx.lineWidth = 1;
    for (const s of minorScores) {
      ctx.beginPath();
      ctx.moveTo(cx, py(s));
      ctx.lineTo(cx + cw, py(s));
      ctx.stroke();
    }
    for (const c of minorCosts) {
      ctx.beginPath();
      ctx.moveTo(px(c), cy);
      ctx.lineTo(px(c), cy + ch);
      ctx.stroke();
    }

    // Major grid & ticks
    ctx.strokeStyle = "rgba(160,175,195,0.34)";
    ctx.fillStyle = "#9aa0a6";
    ctx.font = "13px system-ui, -apple-system, sans-serif";
    for (const s of scoreTicks) {
      const y = py(s);
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx + cw, y);
      ctx.stroke();
      ctx.fillText(`${s}%`, cx + 6, y - 4);
    }
    for (const c of costTicks) {
      const x = px(c);
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x, cy + ch);
      ctx.stroke();
      ctx.fillText(`$${c}`, x + 4, cy + ch - 8);
    }

    // Band dividers
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    for (const c of [1.5, 3.5, 5]) {
      const x = px(c);
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x, cy + ch);
      ctx.stroke();
    }
    ctx.restore();

    // Color-coded connecting lines (when Lines toggle is checked)
    const plotted = cards.map((c) => ({ ...c, left: xAt(c.cost), top: yAt(c.score) }));
    if (showLines) {
      for (const { colour, pts } of modelCurves(plotted)) {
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
      const state = routeState(c, served);
      ctx.save();
      ctx.globalAlpha = state === "routed" ? 1 : 0.65;
      ctx.fillStyle = cardColour(c, colourMode, plotted);
      ctx.beginPath();
      ctx.arc(x, y, c.frontier ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const baseName = String(c.name || "").split(" · ")[0].trim();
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
        const state = routeState(c, served);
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

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const fileName = `iris-model-ladder-${category}.png`;
      const detail = root?.querySelector("#lDetail");

      // 1. Android Capacitor native folder picker (ACTION_CREATE_DOCUMENT)
      const nativeSave = win.Capacitor?.Plugins?.IrisLink?.saveImage;
      if (typeof nativeSave === "function") {
        try {
          const dataUrl = canvas.toDataURL("image/png");
          const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
          const res = await nativeSave({ filename: fileName, base64 });
          if (detail) {
            detail.textContent = res?.saved
              ? `Saved 4K PNG (${fileName}).`
              : "Save cancelled.";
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
        const buf = await blob.arrayBuffer();
        let bin = "";
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        const status = await win.__TAURI_INTERNALS__.invoke("save_file_dialog", {
          filename: fileName,
          base64: btoa(bin),
        });
        if (detail) detail.textContent = status === "cancelled" ? "Save cancelled." : `Saved 4K PNG (${fileName}).`;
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

  function onClick(ev) {
    if (ev.target.closest("[data-close]")) return close();
    if (ev.target.closest("#lShare")) return void sharePng();
    const dot = ev.target.closest("[data-i]");
    if (dot) show(cards[Number(dot.dataset.i)]);
  }

  function repaint() {
    if (!root) return;
    if (!cards.length) {
      // Until the AA ladder loads, the chart says so. It never draws CursorBench rows in its place.
      root.innerHTML = `<div class="lhead"><h2>Model ladder</h2>${closeButtonHtml({ cls: "lclose" })}</div><div class="ldetail">Loading the Artificial Analysis ladder…</div>`;
      return;
    }
    root.innerHTML = markup(colourMode);
    root.classList.toggle("names", showNames);
    root.classList.toggle("no-lines", !showLines);
  }

  function open() {
    if (root) return;
    served = servedVendors(getLegs(), getPoolModels());
    styleOnce();
    root = doc.createElement("div");
    root.className = "ladder";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Model ladder");
    doc.body.appendChild(root);
    root.addEventListener("click", onClick);
    // One delegated listener, so the colour switch can repaint the chart without losing the names toggle.
    const CAT_METRICS = {
      aa_coding_agent: new Set(["aa_frontiercode_2", "aa_terminal_bench_4", "aa_swe_atlas_qna", "aa_terminal_bench_hard"]),
      aa_frontiercode: new Set(["aa_frontiercode_2"]),
      aa_terminal_bench: new Set(["aa_terminal_bench_4"]),
      aa_terminal_bench_hard: new Set(["aa_terminal_bench_hard"]),
      aa_hle_diamond: new Set(["aa_hle_diamond"]),
      aa_gpqa: new Set(["aa_gpqa"]),
      aa_livecodebench: new Set(["aa_livecodebench"]),
      aa_scicode: new Set(["aa_scicode"]),
      aa_aime: new Set(["aa_aime_2025"]),
      aa_tau2: new Set(["aa_tau2"]),
      swebench: new Set(["swebench_resolved"]),
      aider: new Set(["polyglot_pass_rate"]),
      toolathlon: new Set(["toolathlon_verified_pass1"]),
      bfcl: new Set(["bfcl_overall_accuracy"]),
      taubench: new Set(["taubench_banking_pass1"]),
      matharena: new Set(["matharena_expected_performance"]),
      livebench_coding: new Set(["livebench_coding"]),
      livebench_agentic: new Set(["livebench_long_agentic"]),
      livebench_reasoning: new Set(["livebench_reasoning"]),
      designarena: new Set(["design_code_overall_elo"]),
      lmarena_webdev: new Set(["webdev_elo"]),
      kagi: new Set(["kagi_accuracy"]),
      coding: new Set(["cursorbench_4_0_score", "swebench_resolved", "polyglot_pass_rate", "livebench_coding", "aa_livecodebench", "aa_frontiercode_2", "aa_scicode"]),
      coding_agentic: new Set([
        "cursorbench_4_0_score", "swebench_resolved", "polyglot_pass_rate", "livebench_coding", "aa_livecodebench", "aa_frontiercode_2", "aa_scicode",
        "livebench_long_agentic", "toolathlon_verified_pass1", "bfcl_overall_accuracy", "taubench_banking_pass1", "aa_terminal_bench_4", "aa_terminal_bench_hard", "aa_tau2",
      ]),
      cursorbench: new Set(["cursorbench_4_0_score"]),
      agentic: new Set(["livebench_long_agentic", "toolathlon_verified_pass1", "bfcl_overall_accuracy", "taubench_banking_pass1", "aa_terminal_bench_4", "aa_terminal_bench_hard", "aa_tau2"]),
      reasoning: new Set(["livebench_reasoning", "aa_hle_diamond", "aa_hle", "aa_long_context_reasoning", "aa_gpqa", "aa_critpt_hard"]),
      math: new Set(["matharena_expected_performance", "aa_aime_2025"]),
      knowledge: new Set(["aa_gpqa", "aa_mmlu_pro", "aa_ifbench"]),
      design: new Set(["design_code_overall_elo", "webdev_elo"]),
    };
    const VENDOR_NAMES = {
      anthropic: "Anthropic", openai: "OpenAI", google: "Google", "x-ai": "Grok", xai: "Grok",
      deepseek: "DeepSeek", meta: "Meta", "meta-llama": "Meta", mistralai: "Mistral", qwen: "Qwen",
      "z-ai": "Zhipu (GLM)", zhipu: "Zhipu (GLM)", amazon: "Amazon", cohere: "Cohere",
      minimax: "MiniMax", moonshotai: "Moonshot", nousresearch: "Nous", perplexity: "Perplexity",
    };
    let exportCache = null;
    function buildCategoryCards(ds, cat) {
      const modelsById = new Map((ds.models || []).map((m) => [m.id, m]));
      if (cat === "cursorbench") {
        // Keep every effort level (`s.setting`) from LLMBenchmark.ai's CursorBench feed, plus any CursorBench website rows not yet in LLMBenchmark.
        const list = [];
        const seen = new Set();
        for (const s of ds.scores || []) {
          if (s.metric !== "cursorbench_4_0_score" || !modelsById.has(s.modelId)) continue;
          if (s.unit !== "ratio" || !Number.isFinite(s.value) || s.value <= 0) continue;
          const m = modelsById.get(s.modelId);
          const score = Math.round(s.value * 1000) / 10;
          const outP = Number(m.pricing?.outputPerM ?? m.pricing?.minOutputPerM ?? 0);
          const cost = Math.max(0.01, outP > 0 ? outP : 1);
          const rawProv = String(m.provider || s.modelId.split("/")[0] || "Unknown").toLowerCase();
          const vendor = VENDOR_NAMES[rawProv] || rawProv.replace(/(^|[-_])(\w)/g, (_, a, b) => (a ? " " : "") + b.toUpperCase());
          const effort = s.setting ? ` · ${s.setting}` : "";
          const name = `${String(m.name || s.modelId).replace(/^[^:]+:\s*/, "")}${effort}`;
          seen.add(name.toLowerCase());
          list.push({
            name,
            score,
            cost,
            tokens: m.contextLength ? `${Math.round(Number(m.contextLength) / 1000)}k` : "—",
            steps: s.setting ? `effort: ${s.setting}` : "CursorBench",
            vendor,
            band: bandForCost(cost),
            frontier: false,
            ...chartPlace(score, cost),
          });
        }
        // Merge remaining CursorBench website rows from baseCards that LLMBenchmark.ai hasn't imported yet.
        for (const c of baseCards) {
          if (!seen.has(c.name.toLowerCase())) {
            list.push({ ...c, frontier: false });
          }
        }
        const sorted = list.sort((a, b) => b.score - a.score);
        let best = -1;
        for (const c of [...sorted].sort((a, b) => a.cost - b.cost || b.score - a.score)) {
          if (c.score > best) {
            c.frontier = true;
            best = c.score;
          }
        }
        return sorted;
      }
      const byModel = new Map();
      const metrics = cat === "overall" ? null : CAT_METRICS[cat];
      for (const s of ds.scores || []) {
        if (!modelsById.has(s.modelId)) continue;
        if (metrics && !metrics.has(s.metric)) continue;
        let pct = null;
        if (s.unit === "ratio" && Number.isFinite(s.value) && s.value > 0) {
          pct = s.value * 100;
        } else if (s.unit === "elo" && Number.isFinite(s.value) && (s.metric === "design_code_overall_elo" || s.metric === "webdev_elo")) {
          const lo = s.metric === "webdev_elo" ? 1150 : 850;
          const hi = s.metric === "webdev_elo" ? 1850 : 1500;
          pct = Math.max(5, Math.min(98, ((s.value - lo) / (hi - lo)) * 88 + 8));
        }
        if (pct === null) continue;
        const arr = byModel.get(s.modelId) || [];
        arr.push({
          pct,
          label: `${s.source}:${s.metric}`,
          effort: s.setting || null,
          date: s.observedAt || dataDate,
          url: s.sourceUrl || null,
        });
        byModel.set(s.modelId, arr);
      }
      const list = [];
      for (const [id, vals] of byModel.entries()) {
        const m = modelsById.get(id);
        const avg = Math.round((vals.reduce((a, b) => a + b.pct, 0) / vals.length) * 10) / 10;
        const outP = Number(m.pricing?.outputPerM ?? m.pricing?.minOutputPerM ?? 0);
        const cost = Math.max(0.01, outP > 0 ? outP : 1);
        const rawProv = String(m.provider || id.split("/")[0] || "Unknown").toLowerCase();
        const vendor = VENDOR_NAMES[rawProv] || rawProv.replace(/(^|[-_])(\w)/g, (_, a, b) => (a ? " " : "") + b.toUpperCase());
        const band = bandForCost(cost);
        list.push({
          name: String(m.name || id),
          score: avg,
          cost,
          tokens: m.contextLength ? `${Math.round(Number(m.contextLength) / 1000)}k` : "—",
          steps: `${vals.length} bench${vals.length === 1 ? "" : "es"}`,
          vendor,
          band,
          frontier: false,
          provenance: vals.slice(0, 6).map((v) => ({
            label: v.label,
            score: Math.round(v.pct * 10) / 10,
            effort: v.effort,
            date: v.date,
            url: v.url,
          })),
          ...chartPlace(avg, cost),
        });
      }
      // Keep top 75 models for readability, compute Pareto frontier (highest score at each cost).
      const top = list.sort((a, b) => b.score - a.score).slice(0, 75);
      let best = -1;
      for (const c of [...top].sort((a, b) => a.cost - b.cost || b.score - a.score)) {
        if (c.score > best) {
          c.frontier = true;
          best = c.score;
        }
      }
      return top;
    }
    const ALL_CATS = ["cursorbench", ...Object.keys(CAT_METRICS), "overall"];
    function applyCachedCategory(cat) {
      const cached = memCache || readJson(CACHE_KEY);
      if (cached && cached.byCategory && Array.isArray(cached.byCategory[cat]) && cached.byCategory[cat].length > 0) {
        memCache = cached;
        dataDate = cached.dataDate || "";
        cards = cached.byCategory[cat];
        return cached;
      }
      return null;
    }
    async function refreshExport(cat) {
      try {
        if (!exportCache) {
          const res = await fetch("https://api.llmbenchmark.ai/v1/export");
          if (res.ok) exportCache = await res.json();
        }
        const ds = exportCache?.dataset;
        if (ds) {
          dataDate = String(ds.generatedAt || "").slice(0, 10);
          const byCategory = {};
          for (const k of ALL_CATS) byCategory[k] = buildCategoryCards(ds, k);
          memCache = { savedAt: Date.now(), dataDate, byCategory };
          writeJson(CACHE_KEY, memCache);
          if (byCategory[cat]?.length > 0) cards = byCategory[cat];
        }
      } catch {}
    }
    async function loadCategory(cat) {
      category = cat;
      savePrefs();
      if (String(cat).startsWith("image_")) {
        cards = imageLadderCards(cat);
        dataDate = "2026-12-06";
        repaint();
        return;
      }
      const hit = applyCachedCategory(cat);
      if (hit) {
        repaint();
        if (Date.now() - (hit.savedAt || 0) > CACHE_TTL_MS) {
          await refreshExport(cat);
          repaint();
        }
        return;
      }
      // Try bundled snapshot before hitting the network so there is zero cold-load wait.
      try {
        const snapRes = await fetch("./ladder-snapshot.json");
        if (snapRes.ok) {
          const snap = await snapRes.json();
          if (snap?.byCategory) {
            memCache = snap;
            if (applyCachedCategory(cat)) {
              repaint();
              void refreshExport(cat).then(() => repaint());
              return;
            }
          }
        }
      } catch {}
      if (root) {
        root.innerHTML = `<div class="lhead"><h2>Model ladder</h2>${closeButtonHtml({ cls: "lclose" })}</div><div class="ldetail">Loading ${esc(cat)} benchmarks…</div>`;
      }
      await refreshExport(cat);
      repaint();
    }
    // Preload from cache (or download before rendering) using the user's saved category & toggles.
    void loadCategory(category);
    root.addEventListener("change", (ev) => {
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
      if (ev.target.id === "lCategory") void loadCategory(ev.target.value);
      if (ev.target.id === "lColour") {
        colourMode = ev.target.value === "company" ? "company" : "performance";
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
