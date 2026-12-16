/** Natural-language + visual schedule builder, weekly calendar, run status badges, and side-by-side diff compare. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const DAYS = [
  { label: "Sun", val: "0" },
  { label: "Mon", val: "1" },
  { label: "Tue", val: "2" },
  { label: "Wed", val: "3" },
  { label: "Thu", val: "4" },
  { label: "Fri", val: "5" },
  { label: "Sat", val: "6" },
];

export function buildVisualCron(days = [], timeStr = "09:00") {
  const [hhRaw, mmRaw] = String(timeStr || "09:00").split(":");
  const hh = Math.min(23, Math.max(0, Number(hhRaw) || 0));
  const mm = Math.min(59, Math.max(0, Number(mmRaw) || 0));
  const dow = days.length && days.length < 7 ? [...new Set(days)].sort().join(",") : "*";
  return `${mm} ${hh} * * ${dow}`;
}

export function showScheduleBuilderSheet({ onParse, onApplyCron } = {}) {
  const dayButtons = DAYS.map(
    (d) => `<button type="button" class="uxFilterPill on" data-vis-day="${d.val}">${d.label}</button>`,
  ).join("");
  const body = openSheet(
    `<h3>Natural & Visual Schedule Builder</h3>` +
      `<div style="margin:8px 0"><div class="hint" style="margin-bottom:4px">Pick days & time (no cron syntax needed):</div>` +
      `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">${dayButtons}</div>` +
      `<div style="display:flex;gap:8px;align-items:center"><input type="time" id="nlVisTime" value="09:00" class="uxInput" style="width:auto">` +
      `<button type="button" class="opt uxInlineBtn" id="nlVisUse">Build Cron</button></div></div>` +
      `<input id="nlSchedIn" class="uxInput" placeholder="Or type phrase: e.g. every weekday at 8:30am" aria-label="Schedule phrase">` +
      `<div id="nlSchedPreview" class="setGuide" style="margin-top:8px"><p class="hint">Pick days/time or type a phrase to preview cron.</p></div>` +
      `<div class="uxRow" style="gap:8px;margin-top:8px">` +
      `<button type="button" class="opt uxInlineBtn" data-nl-apply disabled>Use Cron</button>` +
      `</div>` +
      closeButtonHtml(),
  );
  const input = body.querySelector("#nlSchedIn");
  const prev = body.querySelector("#nlSchedPreview");
  const applyBtn = body.querySelector("[data-nl-apply]");
  const timeEl = body.querySelector("#nlVisTime");
  let lastCron = "";
  const updateVisual = () => {
    const picked = [...body.querySelectorAll("[data-vis-day].on")].map((b) => b.getAttribute("data-vis-day"));
    lastCron = buildVisualCron(picked, timeEl?.value || "09:00");
    if (applyBtn) applyBtn.disabled = false;
    if (prev) prev.innerHTML = `<div><b>Visual Cron:</b> <code>${esc(lastCron)}</code></div>`;
  };
  body.querySelectorAll("[data-vis-day]").forEach((b) =>
    b.addEventListener("click", () => {
      b.classList.toggle("on");
      updateVisual();
    }),
  );
  timeEl?.addEventListener("change", updateVisual);
  body.querySelector("#nlVisUse")?.addEventListener("click", updateVisual);
  input?.addEventListener("input", async () => {
    const res = await onParse?.(input.value);
    if (!res) return;
    lastCron = res.cron;
    if (applyBtn) applyBtn.disabled = !lastCron;
    if (prev) {
      prev.innerHTML =
        `<div><b>Cron:</b> <code>${esc(res.cron)}</code> (${esc(res.timezone)})</div>` +
        res.nextRuns.map((r) => `<div class="hint">• ${esc(r)}</div>`).join("");
    }
  });
  applyBtn?.addEventListener("click", () => {
    if (lastCron) onApplyCron?.(lastCron);
    closeSheet();
  });
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
}

export function runStatusBadge(entry) {
  if (entry?.ok === false || entry?.status === "failed") return `<span class="botHealthTag warn">❌ Failed</span>`;
  if (entry?.noChange || entry?.status === "no_change") return `<span class="botHealthTag">⏸ No change</span>`;
  return `<span class="botHealthTag">✅ Passed</span>`;
}

export function showScheduleHistorySheet(entries = [], { schedules = [], onRunNow, onSnooze, onToggleMute, onApplyDiff } = {}) {
  const calGrid = schedules.length
    ? `<div class="setGuide" style="margin-bottom:10px"><b>Weekly Schedule Calendar</b>` +
      `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px;margin-top:6px">` +
      schedules
        .map(
          (s) =>
            `<div style="border:1px solid var(--border,#334);border-radius:6px;padding:6px;font-size:12px">` +
            `<b>${esc(s.name)}</b><div class="hint">${esc(s.cron)}</div>` +
            `<div class="hint">${s.muted ? "🔇 Muted" : s.snoozedUntil > Date.now() ? "😴 Snoozed" : s.enabled ? "🟢 Active" : "⏸ Paused"}</div>` +
            `<button type="button" class="smBtn" data-cal-mute="${esc(s.id)}" data-cal-next="${s.muted ? "0" : "1"}" style="margin-top:4px">${s.muted ? "Unmute" : "🔇 Mute"}</button>` +
            `</div>`,
        )
        .join("") +
      `</div></div>`
    : "";

  const cmpOpts = entries
    .map((e, i) => `<option value="${i}">${esc(e.botId)} · ${esc(new Date(e.at).toLocaleTimeString())}</option>`)
    .join("");
  const cmpHtml =
    entries.length >= 2
      ? `<div class="setGuide" style="margin-bottom:10px"><b>Compare Runs Side by Side</b>` +
        `<div style="display:flex;gap:6px;margin-top:6px">` +
        `<select id="histCmpA" class="uxInput">${cmpOpts}</select>` +
        `<select id="histCmpB" class="uxInput">${cmpOpts}</select>` +
        `<button type="button" class="opt uxInlineBtn" id="histCmpGo">Compare</button></div>` +
        `<div id="histCmpOut" style="margin-top:6px"></div></div>`
      : "";

  const rows = entries.length
    ? entries
        .map(
          (e) =>
            `<div class="setGuide" style="margin-bottom:8px">` +
            `<div class="uxSplitRow"><b>${esc(e.botId)}</b> ${runStatusBadge(e)} <small>${esc(new Date(e.at).toLocaleString())}</small></div>` +
            `<pre class="artifactCode" style="max-height:140px">${esc(e.diff || e.summary)}</pre>` +
            `<div class="uxRow" style="gap:6px"><button type="button" class="opt uxInlineBtn" data-hist-run="${esc(e.botId)}">Run Now</button>` +
            `<button type="button" class="opt uxInlineBtn" data-hist-snooze="${esc(e.botId)}">Snooze 1h</button>` +
            (e.diff ? `<button type="button" class="opt uxInlineBtn" data-hist-apply="${esc(e.botId)}">Apply Diff</button>` : "") +
            `</div>` +
            `</div>`,
        )
        .join("")
    : `<p class="hint">No scheduled run history yet.</p>`;

  const body = openSheet(`<h3>Schedule Calendar & Diffs</h3>${calGrid}${cmpHtml}${rows}${closeButtonHtml()}`);
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelectorAll("[data-hist-run]").forEach((b) =>
    b.addEventListener("click", () => onRunNow?.(b.getAttribute("data-hist-run"))),
  );
  body.querySelectorAll("[data-hist-snooze]").forEach((b) =>
    b.addEventListener("click", () => onSnooze?.(b.getAttribute("data-hist-snooze"))),
  );
  body.querySelectorAll("[data-cal-mute]").forEach((b) =>
    b.addEventListener("click", () =>
      onToggleMute?.(b.getAttribute("data-cal-mute"), b.getAttribute("data-cal-next") === "1"),
    ),
  );
  body.querySelectorAll("[data-hist-apply]").forEach((b) =>
    b.addEventListener("click", () => onApplyDiff?.(b.getAttribute("data-hist-apply"))),
  );
  body.querySelector("#histCmpGo")?.addEventListener("click", () => {
    const a = entries[Number(body.querySelector("#histCmpA")?.value || 0)];
    const b = entries[Number(body.querySelector("#histCmpB")?.value || 0)];
    const out = body.querySelector("#histCmpOut");
    if (out && a && b) {
      out.innerHTML =
        `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">` +
        `<pre class="artifactCode" style="max-height:140px">${esc(a.diff || a.summary)}</pre>` +
        `<pre class="artifactCode" style="max-height:140px">${esc(b.diff || b.summary)}</pre></div>`;
    }
  });
}
