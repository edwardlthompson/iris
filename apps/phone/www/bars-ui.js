/** Approval, questionnaire, and queue bars (Cursor Remote chrome). */
import { requirementsSummary } from "./proof-receipt.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const PRIMARY = /^(allow|approve|accept|yes|submit|continue|run|ok)$/i;
const DESTRUCTIVE_RE = /\b(git\s+push|rm\s+-rf|delete_file|drop\s+table|truncate\s+table|--force|reset\s+--hard)\b/i;

/** Whether the reader has the plan menu open. It survives the rebuilds of the queue bar. */
let planMenuOpen = false;
let armedDestructiveBtn = null;
let armedDestructiveTimer = null;

export function isDestructiveApprovalText(text) {
  return DESTRUCTIVE_RE.test(String(text || ""));
}

export function renderActionBar(bar, labels, onTap, { detail = "" } = {}) {
  if (!bar) return;
  const list = labels || [];
  bar.classList.toggle("show", list.length > 0);
  const destructive = isDestructiveApprovalText(detail || list.join(" "));
  if (list.length > 0 && destructive) {
    try {
      navigator.vibrate?.([30, 40, 30]);
    } catch {
      /* haptics optional */
    }
  }
  bar.innerHTML = list
    .map((label, n) => {
      const cls = PRIMARY.test(label)
        ? destructive
          ? "primary destructive"
          : "primary"
        : /stop/i.test(label)
          ? "stop-gen"
          : "";
      return `<button type="button" class="${cls}" data-n="${n}">${esc(label)}</button>`;
    })
    .join("");
  bar.onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const n = Number(btn.dataset.n);
    const label = list[n];
    if (destructive && PRIMARY.test(label) && armedDestructiveBtn !== btn) {
      armedDestructiveBtn = btn;
      btn.textContent = `Confirm: ${label}`;
      clearTimeout(armedDestructiveTimer);
      armedDestructiveTimer = setTimeout(() => {
        if (armedDestructiveBtn === btn) {
          btn.textContent = label;
          armedDestructiveBtn = null;
        }
      }, 4500);
      return;
    }
    armedDestructiveBtn = null;
    clearTimeout(armedDestructiveTimer);
    onTap?.(label, n);
  };
}

export function renderQuestions(bar, qs, onSend) {
  if (!bar) return;
  if (!qs?.list?.length) {
    bar.classList.remove("show");
    bar.innerHTML = "";
    return;
  }
  bar.classList.add("show");
  bar.innerHTML =
    `<div class="qnHead">The Agent is asking you${qs.list.length > 1 ? ` (${qs.list.length})` : ""}</div>` +
    qs.list
      .map((q, qi) => {
        const opts = (q.options || [])
          .map((o, oi) =>
            o.free
              ? `<div class="qnFree"><input data-qi="${qi}" data-oi="${oi}" placeholder="Other…" value="${esc(o.value || "")}"><button type="button" data-qfree="${qi}:${oi}">Set</button></div>`
              : `<button type="button" class="qnOpt${o.sel ? " on" : ""}" data-qi="${qi}" data-oi="${oi}"><b>${String.fromCharCode(65 + oi)}</b><span>${esc(o.label)}</span></button>`,
          )
          .join("");
        return `<div class="qnQ">${esc(q.text)}</div><div class="qnOpts">${opts}</div>`;
      })
      .join("") +
    `<div class="qnAct"><button type="button" data-qpart="skip">Skip</button><button type="button" class="primary" data-qpart="submit">Submit</button></div>`;
  bar.onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.qpart) return onSend?.({ part: btn.dataset.qpart });
    if (btn.dataset.qfree) {
      const [qi, oi] = btn.dataset.qfree.split(":").map(Number);
      return onSend?.({ part: "option", qi, oi, text: btn.previousElementSibling?.value || "" });
    }
    if (btn.dataset.qi != null) {
      onSend?.({ part: "option", qi: Number(btn.dataset.qi), oi: Number(btn.dataset.oi) });
    }
  };
}

/** What the running bubble says: which agent is working, and what it is doing. */
export function runningLabel(runners = []) {
  const first = runners.find((r) => r && r.label);
  if (!first) return "Agent is running";
  if (runners.length > 1) return `${runners.length} agents running`;
  const activity = String(first.activity || "").replace(/\s+/g, " ").trim();
  const short = activity.length > 60 ? `${activity.slice(0, 59)}…` : activity;
  return `${first.label} is working${short ? `: ${short}` : ""}`;
}

/**
 * The queue bar is rebuilt on every host poll. Before it is rebuilt, the open state of the plan menu is read from
 * the menu that is on screen, so a plan the reader opened stays open.
 */
export function renderQueue(
  bar,
  {
    queued = [],
    busy = false,
    runners = [],
    planSteps = [],
    lastCheckpoint = null,
    endOfTurn = false,
    receipt = null,
  } = {},
  onAction,
) {
  if (!bar) return;
  const onScreen = bar.querySelector?.("details.planPill");
  if (onScreen) planMenuOpen = Boolean(onScreen.open);
  let html = "";
  if (planSteps.length) {
    const done = planSteps.filter((s) => s.status === "done").length;
    const cur = planSteps.find((s) => s.status === "in_progress") || planSteps[planSteps.length - 1];
    const detail = planSteps
      .map((s) => {
        const icon = s.status === "done" ? "✓" : s.status === "failed" ? "✗" : s.status === "in_progress" ? "●" : "○";
        return `<div class="planRow">${icon} ${esc(s.title)}</div>`;
      })
      .join("");
    html += `<details class="planPill"${planMenuOpen ? " open" : ""}><summary><span>Plan ${done}/${planSteps.length}${cur ? ` · ${esc(cur.title)}` : ""}</span><button type="button" data-plan-dismiss aria-label="Dismiss plan" style="margin-left:auto">✕</button></summary><div class="planList">${detail}</div></details>`;
  }
  // The running bubble above the composer: a pulsing dot, which agent is working, and a Stop button.
  if (busy) {
    const tail = queued.length
      ? "the messages below are sent in order when this turn ends"
      : "new messages will be queued";
    html += `<div class="run"><i></i><span>${esc(runningLabel(runners))}; ${tail}</span><button type="button" data-stop class="stop-gen">Stop</button></div>`;
  } else if (endOfTurn) {
    // The end-of-turn line, shown once the host is idle and the reply is in: the checkpoint, the requirement count,
    // and the one Turn options button (its menu is in turn-options.js).
    const parts = [];
    if (lastCheckpoint?.id) parts.push(`Checkpoint ready (${esc(lastCheckpoint.id)})`);
    const note = requirementsSummary(receipt?.checklist);
    if (note) parts.push(esc(note));
    html += `<div class="run"><span>${parts.join(" · ") || "Turn finished"}</span><span style="display:flex;gap:6px"><button type="button" class="turnOptionsBtn" data-turn-footer aria-haspopup="dialog">Turn options</button></span></div>`;
  }
  if (queued.length) {
    html += `<div class="qh">Queued: ${queued.length}</div>`;
    html += queued
      .map(
        (q) =>
          `<div class="q"><span class="qt">${esc(q.t || "")}</span><button type="button" data-q="${esc(q.id)}" data-a="remove">Delete</button></div>`,
      )
      .join("");
  }
  bar.innerHTML = html;
  bar.classList.toggle("show", Boolean(html));
  bar.onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if ("planDismiss" in btn.dataset) {
      ev.preventDefault();
      ev.stopPropagation();
      return onAction?.({ action: "dismissPlan" });
    }
    if ("stop" in btn.dataset) return onAction?.({ action: "stop" });
    if ("turnFooter" in btn.dataset) return onAction?.({ action: "turnMenu" });
    if (btn.dataset.a) onAction?.({ action: btn.dataset.a, id: btn.dataset.q });
  };
}
