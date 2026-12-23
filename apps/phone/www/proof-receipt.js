/**
 * What a turn checked, in plain words: each requirement from the prompt with its status written out, the second check
 * by a different model, and the choices Turbo mode made for you. The turn options menu (turn-options.js) shows it.
 * Semantic tokens only, touch targets of at least 44px, and an icon as well as a colour for every status.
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

/** What each checklist status means, in words a reader does not have to decode. Any other status is not checked yet. */
const REQUIREMENT_STATUS = {
  met: { icon: "✓", tone: "ok", words: "Done (checked)" },
  unmet: { icon: "!", tone: "bad", words: "Not done yet, needs a fix" },
  deferred: { icon: "⏸", tone: "warn", words: "Deferred, left for later" },
};
const NOT_CHECKED = { icon: "·", tone: "muted", words: "Not checked yet" };

/** One row per checklist item: "Requirement 1" (from R1), its text, and its status in words. */
export function requirementRows(checklist) {
  const items = Array.isArray(checklist) ? checklist : [];
  return items.map((item, i) => {
    const id = String(item?.id ?? `R${i + 1}`);
    const digits = /^R(\d+)$/i.exec(id)?.[1];
    const number = digits ? Number(digits) : i + 1;
    const status = Object.hasOwn(REQUIREMENT_STATUS, item?.status)
      ? REQUIREMENT_STATUS[item.status]
      : NOT_CHECKED;
    return {
      id,
      number,
      label: `Requirement ${number}`,
      text: String(item?.text ?? ""),
      statusWords: status.words,
      tone: status.tone,
      icon: status.icon,
    };
  });
}

/** "2 of 4 requirements done", or nothing when the turn has no requirements. */
export function requirementsSummary(checklist) {
  const rows = requirementRows(checklist);
  if (!rows.length) return "";
  const done = rows.filter((r) => r.tone === "ok").length;
  return `${done} of ${rows.length} requirement${rows.length === 1 ? "" : "s"} done`;
}

/** The receipt's sections: the requirements, the second check and the Turbo choices. Empty when there is nothing to show. */
export function proofReceiptHtml(data) {
  if (!data || typeof data !== "object") return "";
  const checklist = Array.isArray(data.checklist) ? data.checklist : [];
  const adv = data.adversary && typeof data.adversary === "object" ? data.adversary : null;
  const decisions = Array.isArray(data.decisions) ? data.decisions : [];
  const hasSecondCheck = Boolean(
    adv && adv.reviewerKind !== "skipped" && adv.reviewerModel && adv.reviewerModel !== "none",
  );
  if (!checklist.length && !hasSecondCheck && !decisions.length) return "";

  const rows = requirementRows(checklist)
    .map(
      (r) =>
        `<li class="prReq ${r.tone}"><span class="prReqIcon" aria-hidden="true">${r.icon}</span><span class="prReqText"><strong>${esc(r.label)}:</strong> ${esc(r.text)}</span><span class="prReqStatus">${esc(r.statusWords)}</span></li>`,
    )
    .join("");
  const requirements = rows
    ? `<div class="prBlock"><h3 class="prTitle">Requirements from your prompt</h3><p class="prHelp">Each line is one thing your prompt asked for.</p><ul class="prChecklist" aria-label="Requirements from your prompt">${rows}</ul></div>`
    : "";

  let secondCheck = "";
  if (hasSecondCheck) {
    const ms = Number.isFinite(adv.latencyMs) ? ` · ${Math.round(adv.latencyMs)} ms` : "";
    const cost = Number.isFinite(adv.costUsd) && adv.costUsd > 0 ? ` · $${adv.costUsd.toFixed(3)}` : "";
    const gaps = adv.objections?.length || 1;
    const verdict = adv.approved
      ? `approved this turn${ms}${cost}`
      : `flagged ${gaps} ${gaps === 1 ? "problem" : "problems"}`;
    const jev = adv.jevTokensRemaining != null ? formatJevBalance(adv.jevTokensRemaining) : "";
    secondCheck = `<div class="prBlock"><p class="prStamp ${adv.approved ? "ok" : "warn"}">${adv.approved ? "✓" : "!"} Second check by a different model (${esc(adv.reviewerModel)}) ${verdict}</p>${jev ? `<p class="prJevDial">Jev tokens left: ${esc(jev)}</p>` : ""}</div>`;
  }

  const decisionRows = decisions
    .slice(0, 3)
    .map((d) => {
      const alts = Array.isArray(d.choices) ? d.choices.filter((c) => c !== d.chosen) : [];
      const alt = alts[0];
      const change = alt
        ? `<button type="button" class="turnMenuBtn" data-overrule-decision="${esc(d.id)}" data-overrule-choice="${esc(alt)}">Use ${esc(alt)} and run again</button>`
        : "";
      return `<div class="prDecisionRow"><span class="prDecisionText"><strong>Question:</strong> ${esc(String(d.question || "").slice(0, 120))}<br>Turbo mode picked <strong>${esc(d.chosen)}</strong>.</span>${change}</div>`;
    })
    .join("");
  const decisionsBlock = decisionRows
    ? `<div class="prBlock"><h3 class="prTitle">Choices made for you</h3><p class="prHelp">Turbo mode picked these without asking. Pick the other option to run the turn again with it.</p>${decisionRows}</div>`
    : "";

  return `<section class="proofReceipt" aria-label="What this turn checked">${requirements}${secondCheck}${decisionsBlock}</section>`;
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
