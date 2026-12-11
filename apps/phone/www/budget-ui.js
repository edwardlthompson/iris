/** Budget Guardrails, Savings & Streak Meter, Cost Replay, Quiet Hours, and Quick-Start sheet (P6). */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function budgetSheetHtml(summary = {}, replay = null) {
  const cfg = summary.config || { monthlyCapUsd: 25, softThrottlePct: 80, quietHours: { enabled: false, startHour: 23, endHour: 7 } };
  const spent = Number(summary.spentUsd || 0).toFixed(2);
  const cap = cfg.monthlyCapUsd > 0 ? `$${cfg.monthlyCapUsd}` : "No cap";
  const saved = Number(summary.savedUsd30d || 0).toFixed(2);
  const pctUsed = Math.min(100, Math.max(0, Number(summary.pctUsed || 0)));
  const qh = cfg.quietHours || { enabled: false, startHour: 23, endHour: 7 };
  const pending = Number(summary.digestPending || 0);
  const streak = Number(replay?.streakDays ?? summary.streakDays ?? 0);

  const capBtns = [10, 25, 50, 100, 0]
    .map(
      (n) =>
        `<button type="button" class="opt uxInlineBtn${cfg.monthlyCapUsd === n ? " on" : ""}" data-cap="${n}">${n === 0 ? "No cap" : `$${n}`}</button>`,
    )
    .join("");

  const replayBox = replay
    ? `<div class="uxReplayCard" role="status">` +
      `<div class="setLine"><b>Transcript replay</b> ${Number(replay.turns || 0)} turns analyzed</div>` +
      `<div class="setLine">Expensive baseline: <b>$${Number(replay.maxUsd || 0).toFixed(2)}</b> · Iris ladder: <b>$${Number(replay.ladderUsd || 0).toFixed(2)}</b></div>` +
      `<div class="setLine">Estimated savings: <b>$${Number(replay.savedUsd || 0).toFixed(2)} (${Number(replay.savedPct || 0)}%)</b></div>` +
      `</div>`
    : "";

  return (
    `<h3>Budget</h3>` +
    `<p class="hint">Budget keeps paid model spend in check. Iris tracks what this month's runs cost, eases off before the cap, and shows what routing saved.</p>` +
    `<div class="uxSectionHead">This month</div>` +
    `<div class="setGuide">` +
    `<div class="uxSplitRow"><span><b>Spent</b> $${spent} of ${esc(cap)} (${pctUsed}%)</span>` +
    (streak > 0 ? `<span class="uxBadge ok">${streak}d savings streak</span>` : "") +
    `</div>` +
    `<div class="uxMeter" role="progressbar" aria-valuenow="${pctUsed}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pctUsed}%"></span></div>` +
    (summary.throttled ? `<div class="setLine"><b>Budget saver ON</b> Auto is using Savings models</div>` : "") +
    `</div>` +
    `<div class="uxSectionHead">Monthly spend cap</div>` +
    `<p class="hint">Tap a cap. At ${cfg.softThrottlePct}% of it, Auto switches to the cheapest good models until the month resets.</p>` +
    `<div class="uxCapRow">${capBtns}</div>` +
    `<div class="uxSectionHead">Savings</div>` +
    `<div class="setGuide">` +
    `<div class="setLine"><b>Saved (30 days)</b> ~$${saved} over ${summary.turns30d ?? 0} turns, compared with always using the top model</div>` +
    `</div>` +
    `<p class="hint">Replay reads this PC's local agent transcripts and prices them both ways: top model every turn vs the Iris ladder.</p>` +
    `<button type="button" class="opt uxSecondaryBtn" data-cost-replay><span class="lbl">Replay transcripts (top model vs Iris)</span></button>` +
    replayBox +
    `<div class="uxSectionHead">Quiet hours</div>` +
    `<div class="setGuide">` +
    `<div class="setLine"><b>Status</b> ${qh.enabled ? `On (${qh.startHour}:00 – ${qh.endHour}:00)` : "Off"}</div>` +
    `</div>` +
    `<p class="hint">Overnight scheduled runs queue into one Morning Digest instead of waking you.</p>` +
    `<button type="button" class="opt" data-qh-toggle><span class="lbl">${qh.enabled ? "Turn Quiet Hours Off" : "Turn Quiet Hours On (11 PM – 7 AM)"}</span></button>` +
    (pending > 0
      ? `<button type="button" class="opt" data-flush><span class="lbl">View Morning Digest (${pending} queued)</span></button>`
      : "") +
    `<div class="uxSectionHead">Setup</div>` +
    `<div class="dkActions">` +
    `<button type="button" class="opt dkBtn" data-onboard>Quick-Start Setup</button>` +
    `<button type="button" class="opt dkBtn" data-import-open>Open Import</button>` +
    `</div>` +
    closeButtonHtml()
  );
}

export function showBudgetSheet(summary = {}, actions = {}, replay = null) {
  const cfg = summary.config || { monthlyCapUsd: 25, softThrottlePct: 80, quietHours: { enabled: false, startHour: 23, endHour: 7 } };
  const qh = cfg.quietHours || { enabled: false, startHour: 23, endHour: 7 };
  openSheet(budgetSheetHtml(summary, replay));
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-cap],[data-qh-toggle],[data-flush],[data-onboard],[data-import-open],[data-cost-replay],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.dataset.cap != null) return actions.onSave?.({ monthlyCapUsd: Number(t.dataset.cap) });
    if (t.hasAttribute("data-qh-toggle")) {
      return actions.onSave?.({
        quietHours: { enabled: !qh.enabled, startHour: qh.startHour ?? 23, endHour: qh.endHour ?? 7 },
      });
    }
    if (t.hasAttribute("data-cost-replay")) return actions.onCostReplay?.();
    if (t.hasAttribute("data-import-open")) return actions.onImport?.();
    if (t.hasAttribute("data-flush")) {
      closeSheet();
      return actions.onFlushDigest?.();
    }
    if (t.hasAttribute("data-onboard")) {
      closeSheet();
      actions.onQuickStart?.();
    }
  };
}
