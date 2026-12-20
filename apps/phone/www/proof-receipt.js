/**
 * Phone Proof Receipt Card (#107).
 * Renders verified `R1..Rn` checklist badges, independent Cross-Model Adversary stamp,
 * Jev SystemOne balance pill, 1-tap Overrule & Re-run for Turbo decisions, and 1-tap Undo Turn.
 * Follows `docs/ux-ui-guidelines.md`: semantic tokens only, >= 44px touch targets, non-color icons.
 */

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export function formatJevBalance(tokens) {
  const n = Number(tokens);
  if (!Number.isFinite(n) || n < 0) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function statusBadge(item) {
  const st = item?.status || "pending";
  if (st === "met") return { icon: "✓", cls: "prReq ok", label: "Verified" };
  if (st === "unmet") return { icon: "!", cls: "prReq bad", label: "Needs fix" };
  if (st === "deferred") return { icon: "⏸", cls: "prReq warn", label: "Deferred" };
  return { icon: "·", cls: "prReq muted", label: "Pending" };
}

export function proofReceiptHtml(data) {
  if (!data || typeof data !== "object") return "";
  const checklist = Array.isArray(data.checklist) ? data.checklist : [];
  const adv = data.adversary && typeof data.adversary === "object" ? data.adversary : null;
  const decisions = Array.isArray(data.decisions) ? data.decisions : [];
  const turnId = data.turnId ? String(data.turnId) : "";

  const hasContent =
    checklist.length > 0 ||
    (adv && adv.reviewerKind !== "skipped") ||
    decisions.length > 0 ||
    Boolean(turnId);
  if (!hasContent) return "";

  const reqPills = checklist
    .map((r) => {
      const b = statusBadge(r);
      const summary = `${r.id}: ${r.text || ""}`;
      return `<span class="${b.cls}" role="listitem" title="${esc(summary)}" aria-label="${esc(`${r.id} ${b.label}: ${r.text || ""}`)}">${b.icon} ${esc(r.id)}</span>`;
    })
    .join("");

  let stampHtml = "";
  if (adv && adv.reviewerKind !== "skipped" && adv.reviewerModel && adv.reviewerModel !== "none") {
    const icon = adv.approved ? "✓" : "!";
    const cls = adv.approved ? "prStamp ok" : "prStamp warn";
    const ms = Number.isFinite(adv.latencyMs) ? ` · ${Math.round(adv.latencyMs)}ms` : "";
    const cost =
      Number.isFinite(adv.costUsd) && adv.costUsd > 0 ? ` · $${adv.costUsd.toFixed(3)}` : "";
    const verdict = adv.approved
      ? `Verified by ${adv.reviewerModel}${ms}${cost}`
      : `Adversary (${adv.reviewerModel}) flagged ${adv.objections?.length || 1} gap(s)`;
    stampHtml = `<span class="${cls}">${icon} ${esc(verdict)}</span>`;
  }

  const jevBal = adv?.jevTokensRemaining != null ? formatJevBalance(adv.jevTokensRemaining) : "";
  const jevHtml = jevBal
    ? `<span class="prJevDial" title="Jev SystemOne remaining token balance">Jev · ${esc(jevBal)} left</span>`
    : "";

  const decisionRows = decisions
    .slice(0, 3)
    .map((d) => {
      const alts = Array.isArray(d.choices) ? d.choices.filter((c) => c !== d.chosen) : [];
      const altChoice = alts[0] || "Alternative approach";
      return `<div class="prDecisionRow">
        <span class="prDecisionText">Turbo chose <strong>${esc(d.chosen)}</strong> for “${esc(String(d.question || "").slice(0, 90))}”</span>
        <button type="button" class="uxSecondaryBtn prActionBtn" data-overrule-decision="${esc(d.id)}" data-overrule-choice="${esc(altChoice)}" aria-label="${esc(`Overrule Turbo choice and re-run with ${altChoice}`)}">Overrule &amp; Re-run</button>
      </div>`;
    })
    .join("");

  const undoHtml = turnId
    ? `<button type="button" class="uxSecondaryBtn prUndoBtn" data-undo-turn="${esc(turnId)}" aria-label="Undo turn and restore pre-turn files">↺ Undo Turn</button>`
    : "";

  return `<section class="proofReceipt" aria-label="Turn verification receipt">
    <div class="prHeader">
      ${stampHtml}
      ${jevHtml}
    </div>
    ${reqPills ? `<div class="prChecklist" role="list" aria-label="Requirements checklist">${reqPills}</div>` : ""}
    ${decisionRows}
    ${undoHtml ? `<div class="prFooter">${undoHtml}</div>` : ""}
  </section>`;
}

/** Lightweight store accumulating live checklist, Turbo decisions, and Adversary receipt for the active turn. */
export function createProofReceiptStore() {
  let active = { turnId: "", checklist: [], adversary: null, decisions: [] };
  let lastCompleted = null;

  return {
    ingest(ev) {
      if (!ev || typeof ev !== "object") return;
      if (ev.turnId) active.turnId = String(ev.turnId);
      if (Array.isArray(ev.items)) active.checklist = ev.items;
      if (Array.isArray(ev.checklist) && ev.checklist.length) active.checklist = ev.checklist;
      if (ev.decision && ev.decision.id) {
        if (!active.decisions.some((d) => d.id === ev.decision.id)) {
          active.decisions = [...active.decisions, ev.decision];
        }
      }
      if (ev.receipt) {
        active.adversary = ev.receipt;
        lastCompleted = { ...active, checklist: [...active.checklist], decisions: [...active.decisions] };
      }
    },
    finalizeTurn(fallbackTurnId = "") {
      if (
        active.checklist.length > 0 ||
        active.adversary ||
        active.decisions.length > 0 ||
        fallbackTurnId
      ) {
        lastCompleted = {
          turnId: active.turnId || fallbackTurnId,
          checklist: [...active.checklist],
          adversary: active.adversary,
          decisions: [...active.decisions],
        };
      }
      active = { turnId: "", checklist: [], adversary: null, decisions: [] };
      return lastCompleted;
    },
    latest() {
      return lastCompleted;
    },
    clear() {
      active = { turnId: "", checklist: [], adversary: null, decisions: [] };
      lastCompleted = null;
    },
  };
}
