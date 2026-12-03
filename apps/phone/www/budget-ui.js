/** Budget Guardrails, Quiet Hours, Morning Digest, and Quick-Start Connect sheet. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showBudgetSheet(summary = {}, actions = {}) {
  const cfg = summary.config || { monthlyCapUsd: 25, softThrottlePct: 80, quietHours: { enabled: false, startHour: 23, endHour: 7 } };
  const spent = Number(summary.spentUsd || 0).toFixed(2);
  const cap = cfg.monthlyCapUsd > 0 ? `$${cfg.monthlyCapUsd}` : "No cap";
  const saved = Number(summary.savedUsd30d || 0).toFixed(2);
  const qh = cfg.quietHours || { enabled: false, startHour: 23, endHour: 7 };
  const pending = Number(summary.digestPending || 0);

  const capBtns = [10, 25, 50, 100, 0]
    .map(
      (n) =>
        `<button type="button" class="opt${cfg.monthlyCapUsd === n ? " on" : ""}" style="width:auto;padding:6px 10px;margin:0" data-cap="${n}">${n === 0 ? "No cap" : `$${n}`}</button>`,
    )
    .join("");

  openSheet(
    `<h3>Budget & Quiet Hours</h3>` +
      `<div class="setGuide">` +
      `<div class="setLine"><b>Month spend</b> $${spent} / ${esc(cap)} (${summary.pctUsed ?? 0}%)${summary.throttled ? " · <b>Budget saver ON</b>" : ""}</div>` +
      `<div class="setLine"><b>Smart-routing saved (30d)</b> ~$${saved} across ${summary.turns30d ?? 0} turns</div>` +
      `<p class="hint">At ${cfg.softThrottlePct}% of your monthly cap, Iris automatically switches Auto bots to top Fast/Savings models.</p>` +
      `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${capBtns}</div>` +
      `</div>` +
      `<div class="setGuide" style="margin-top:10px">` +
      `<div class="setLine"><b>Quiet Hours</b> ${qh.enabled ? `On (${qh.startHour}:00 – ${qh.endHour}:00)` : "Off"}</div>` +
      `<p class="hint">Scheduled briefings during Quiet Hours queue into one Morning Digest instead of waking you.</p>` +
      `<button type="button" class="opt" data-qh-toggle><span class="lbl">${qh.enabled ? "Turn Quiet Hours Off" : "Turn Quiet Hours On (11 PM – 7 AM)"}</span></button>` +
      (pending > 0
        ? `<button type="button" class="opt" data-flush><span class="lbl">View Morning Digest (${pending} queued)</span></button>`
        : "") +
      `</div>` +
      `<button type="button" class="opt" style="margin-top:10px" data-onboard><span class="lbl">Quick-Start Setup (CLIs & Venice)</span></button>` +
      closeButtonHtml(),
  );

  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-cap],[data-qh-toggle],[data-flush],[data-onboard],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.dataset.cap != null) {
      actions.onSave?.({ monthlyCapUsd: Number(t.dataset.cap) });
      return;
    }
    if (t.hasAttribute("data-qh-toggle")) {
      actions.onSave?.({
        quietHours: { enabled: !qh.enabled, startHour: qh.startHour ?? 23, endHour: qh.endHour ?? 7 },
      });
      return;
    }
    if (t.hasAttribute("data-flush")) {
      closeSheet();
      actions.onFlushDigest?.();
      return;
    }
    if (t.hasAttribute("data-onboard")) {
      closeSheet();
      actions.onQuickStart?.();
    }
  };
}
