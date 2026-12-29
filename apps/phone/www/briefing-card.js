/** Morning Briefing card on cold open + Smart Notification Triage filter (P7). */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Smart Notification Triage: mid-turn stream updates stay silent so the user is never spammed.
 * Honors user-configured Notification Channels (OD-6 defaults: turn_end, routing_failover, errors, approvals ON).
 */
const ALERT_CHANNEL = {
  turn_start: "turn_start",
  turn_complete: "turn_end",
  turn_failover: "routing_failover",
  routing_stage1: "routing_stage1",
  error: "errors",
  tool_approval: "approvals",
  approval: "approvals",
  question: "approvals",
  needs_you: "approvals",
};

const DEFAULT_CHANNELS = {
  turn_start: false,
  turn_end: true,
  routing_stage1: false,
  routing_failover: true,
  errors: true,
  approvals: true,
};

export function shouldAlertTurnEvent(eventType, { quietActive = false, channels = null } = {}) {
  const kind = String(eventType || "");
  const channel = ALERT_CHANNEL[kind];
  if (!channel) return false;
  const enabled = channels ? { ...DEFAULT_CHANNELS, ...channels } : DEFAULT_CHANNELS;
  if (!enabled[channel]) return false;
  if (quietActive && kind === "turn_complete") return false;
  return true;
}

export function shouldShowBriefing(data) {
  if (!data) return false;
  return (
    Number(data.digestCount || 0) > 0 ||
    Number(data.checkpointsCount || 0) > 0 ||
    Number(data.turns30d || 0) > 0
  );
}

export function briefingCardHtml(data) {
  if (!shouldShowBriefing(data)) return "";
  const digest = Number(data.digestCount || 0);
  const cps = Number(data.checkpointsCount || 0);
  const saved = Number(data.savedUsd30d || 0).toFixed(2);
  const streak = Number(data.streakDays || 0);
  const pills = [];
  if (digest > 0) pills.push(`${digest} overnight digest${digest === 1 ? "" : "s"}`);
  if (Number(data.turns30d || 0) > 0) pills.push(`~$${saved} saved (30d)`);
  if (streak > 0) pills.push(`${streak}d streak`);
  if (cps > 0) pills.push(`${cps} checkpoint${cps === 1 ? "" : "s"}`);

  return (
    `<div class="uxBriefing" role="region" aria-label="Workspace briefing">` +
    `<div class="uxBriefHead">` +
    `<span><b>Briefing · ${esc(data.repo || "Workspace")}</b></span>` +
    `<button type="button" class="uxIconDismiss" data-brief-dismiss aria-label="Dismiss briefing">✕</button>` +
    `</div>` +
    `<div class="uxBriefMeta">${esc(pills.join(" · "))}</div>` +
    `<div class="uxBriefActions">` +
    (digest > 0 ? `<button type="button" class="uxInlineBtn primary" data-brief-digest>Open digest (${digest})</button>` : "") +
    (cps > 0 ? `<button type="button" class="uxInlineBtn" data-brief-diff>Review diff &amp; checkpoints</button>` : "") +
    `<button type="button" class="uxInlineBtn" data-brief-import>Workspace check</button>` +
    `</div>` +
    `</div>`
  );
}

export function renderBriefingCard(el, data, { onDigest, onDiff, onImport, onDismiss } = {}) {
  if (!el) return;
  const html = briefingCardHtml(data);
  el.hidden = !html;
  el.innerHTML = html;
  if (!html) return;
  el.onclick = (ev) => {
    if (ev.target.closest("[data-brief-dismiss]")) {
      el.hidden = true;
      el.innerHTML = "";
      onDismiss?.();
    } else if (ev.target.closest("[data-brief-digest]")) onDigest?.();
    else if (ev.target.closest("[data-brief-diff]")) onDiff?.();
    else if (ev.target.closest("[data-brief-import]")) onImport?.();
  };
}
