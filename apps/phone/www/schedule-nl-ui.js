/** Natural-language schedule builder + calendar/history & day-over-day diff viewer. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showScheduleBuilderSheet({ onParse, onApplyCron } = {}) {
  const body = openSheet(
    `<h3>Natural Schedule Builder</h3>` +
      `<input id="nlSchedIn" class="uxInput" placeholder="e.g. every weekday at 8:30am" aria-label="Schedule phrase">` +
      `<div id="nlSchedPreview" class="setGuide" style="margin-top:8px"><p class="hint">Type a schedule phrase to preview cron & next 3 runs.</p></div>` +
      `<div class="uxRow" style="gap:8px;margin-top:8px">` +
      `<button type="button" class="opt uxInlineBtn" data-nl-apply disabled>Use Cron</button>` +
      `</div>` +
      closeButtonHtml(),
  );
  const input = body.querySelector("#nlSchedIn");
  const prev = body.querySelector("#nlSchedPreview");
  const applyBtn = body.querySelector("[data-nl-apply]");
  let lastCron = "";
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

export function showScheduleHistorySheet(entries = [], { onRunNow, onSnooze } = {}) {
  const rows = entries.length
    ? entries
        .map(
          (e) =>
            `<div class="setGuide" style="margin-bottom:8px">` +
            `<div class="uxSplitRow"><b>${esc(e.botId)}</b><small>${esc(new Date(e.at).toLocaleString())}</small></div>` +
            `<pre class="artifactCode" style="max-height:140px">${esc(e.diff || e.summary)}</pre>` +
            `<div class="uxRow" style="gap:6px"><button type="button" class="opt uxInlineBtn" data-hist-run="${esc(e.botId)}">Run Now</button><button type="button" class="opt uxInlineBtn" data-hist-snooze="${esc(e.botId)}">Snooze 1h</button></div>` +
            `</div>`,
        )
        .join("")
    : `<p class="hint">No scheduled run history yet.</p>`;
  const body = openSheet(`<h3>Schedule Calendar & Diffs</h3>${rows}${closeButtonHtml()}`);
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelectorAll("[data-hist-run]").forEach((b) =>
    b.addEventListener("click", () => onRunNow?.(b.getAttribute("data-hist-run"))),
  );
  body.querySelectorAll("[data-hist-snooze]").forEach((b) =>
    b.addEventListener("click", () => onSnooze?.(b.getAttribute("data-hist-snooze"))),
  );
}
