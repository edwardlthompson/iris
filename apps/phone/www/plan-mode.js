/**
 * Regular Chat Planning Mode:
 * - Toggles read-only brainstorming (prevents execution).
 * - Extracts numbered plan steps from replies.
 * - Saves approved plans to BUILD_PLAN.md and executes them step-by-step.
 */
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export function parsePlanSteps(text) {
  const lines = String(text || "").split(/\r?\n/);
  const steps = [];
  for (const raw of lines) {
    const line = raw.trim();
    const m = /^\d+[.)]\s+(.+)$/.exec(line) || /^[-*]\s+\[\s?\]\s+(.+)$/.exec(line);
    const body = (m?.[1] || "").replace(/\*\*/g, "").trim();
    if (body.length >= 6) steps.push(body);
  }
  return steps.slice(0, 20);
}

export function createPlanMode({ btnEl, barEl, promptEl, onSavePlan, onRunStep, onQueueSteps }) {
  let active = localStorage.getItem("iris.planMode") === "1";
  let draftTitle = "";
  let draftSteps = [];
  let nextIndex = 0;
  let savedNote = "";

  function syncButton() {
    if (btnEl) {
      btnEl.classList.toggle("on", active);
      btnEl.setAttribute("aria-pressed", active ? "true" : "false");
      btnEl.title = active
        ? "Plan Mode ON (read-only brainstorm — won't execute)"
        : "Plan Mode OFF — tap to brainstorm without executing";
    }
    if (promptEl) {
      promptEl.placeholder = active
        ? "Brainstorm a plan (read-only — won't execute)…"
        : "Message Iris…";
    }
  }

  function renderBar() {
    if (!barEl) return;
    if (!active && !draftSteps.length) {
      barEl.hidden = true;
      barEl.innerHTML = "";
      return;
    }
    barEl.hidden = false;
    if (!draftSteps.length) {
      barEl.innerHTML =
        `<div class="planBanner">` +
        `<span>📋 <b>Plan Mode</b> — brainstorming only (no edits or commands will run).</span>` +
        `<button type="button" class="planChipBtn" data-pm="toggle">Exit Plan Mode</button>` +
        `</div>`;
      return;
    }
    const remaining = draftSteps.length - nextIndex;
    const items = draftSteps
      .map(
        (s, i) =>
          `<div class="planStep${i < nextIndex ? " done" : i === nextIndex ? " next" : ""}">` +
          `<span>${i < nextIndex ? "✅" : `${i + 1}.`}</span><span>${esc(s)}</span></div>`,
      )
      .join("");
    barEl.innerHTML =
      `<div class="planCard">` +
      `<div class="planCardHead">` +
      `<span>📋 <b>Draft Plan</b> (${draftSteps.length} steps)${savedNote ? ` · ${esc(savedNote)}` : ""}</span>` +
      `<button type="button" class="planChipBtn" data-pm="clear" aria-label="Clear plan">✕</button>` +
      `</div>` +
      `<div class="planSteps">${items}</div>` +
      `<div class="planCardAct">` +
      `<button type="button" class="planChipBtn primary" data-pm="save">+ Add to BUILD_PLAN.md</button>` +
      (remaining > 0
        ? `<button type="button" class="planChipBtn" data-pm="next">▶ Run Step ${nextIndex + 1}/${draftSteps.length}</button>` +
          (remaining > 1
            ? `<button type="button" class="planChipBtn" data-pm="all">⏩ Queue All (${remaining})</button>`
            : "")
        : `<span class="planDoneTag">All steps sent</span>`) +
      `</div></div>`;
  }

  function setActive(on) {
    active = Boolean(on);
    localStorage.setItem("iris.planMode", active ? "1" : "0");
    syncButton();
    renderBar();
  }

  btnEl?.addEventListener("click", () => setActive(!active));

  barEl?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-pm]");
    if (!btn) return;
    const act = btn.dataset.pm;
    if (act === "toggle") {
      setActive(false);
    } else if (act === "clear") {
      draftSteps = [];
      draftTitle = "";
      nextIndex = 0;
      savedNote = "";
      renderBar();
    } else if (act === "save") {
      if (!draftSteps.length) return;
      onSavePlan(draftTitle || "Brainstormed Plan", draftSteps);
    } else if (act === "next") {
      if (nextIndex >= draftSteps.length) return;
      const stepNum = nextIndex + 1;
      const stepText = draftSteps[nextIndex++];
      setActive(false);
      onRunStep(
        `Execute step ${stepNum}/${draftSteps.length} of our approved plan (${draftTitle || "Plan"}): ${stepText}`,
      );
      renderBar();
    } else if (act === "all") {
      const rest = draftSteps.slice(nextIndex);
      if (!rest.length) return;
      const start = nextIndex;
      nextIndex = draftSteps.length;
      setActive(false);
      onQueueSteps(
        rest.map(
          (step, i) =>
            `Execute step ${start + i + 1}/${draftSteps.length} of our approved plan (${draftTitle || "Plan"}): ${step}`,
        ),
      );
      renderBar();
    }
  });

  syncButton();
  renderBar();

  return {
    isActive: () => active,
    setActive,
    noteUserTopic(text) {
      if (active && text && !draftTitle) draftTitle = String(text).trim().slice(0, 80);
    },
    ingestReply(text) {
      if (!active) return;
      const parsed = parsePlanSteps(text);
      if (parsed.length >= 2) {
        draftSteps = parsed;
        nextIndex = 0;
        savedNote = "";
        renderBar();
      }
    },
    markSaved(count) {
      savedNote = `Added ${count} rows to BUILD_PLAN.md`;
      renderBar();
    },
  };
}
