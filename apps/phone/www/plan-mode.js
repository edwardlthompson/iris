/**
 * Unified 6-Mode Pill & Action Cards for Iris Chat:
 * ⚡ Agent | 📋 Plan | 💬 Ask | 🐞 Debug | 🔍 Review | 🌿 Sandbox
 */
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export const CHAT_MODES = [
  { id: "agent", icon: "⚡", glyph: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />', label: "Agent", desc: "Full read, write & run execution", ph: "Message Iris…" },
  { id: "plan", icon: "📋", glyph: '<rect x="7" y="4" width="10" height="4" rx="1" /><path d="M9 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" /><path d="M9 13h6M9 17h4" />', label: "Plan", desc: "Read-only brainstorm → BUILD_PLAN.md", ph: "Brainstorm a plan (read-only — won't execute)…" },
  { id: "ask", icon: "💬", glyph: '<path d="M4 5h16v11H9l-5 4V5z" />', label: "Ask", desc: "Read-only Q&A on fast, low-cost models", ph: "Ask about the codebase (read-only, low-cost)…" },
  { id: "debug", icon: "🐞", glyph: '<rect x="8" y="7" width="8" height="12" rx="4" /><path d="M12 7V4M9 4l2 2M15 4l-2 2M8 11H4M20 11h-4M8 15H4M20 15h-4" />', label: "Debug", desc: "Hypothesis-first root-cause hunting", ph: "Describe the bug or paste an error (hypothesis-first)…" },
  { id: "review", icon: "🔍", glyph: '<circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" />', label: "Review", desc: "Read-only diff & security audit", ph: "Review current git diff or a file (read-only)…" },
  { id: "sandbox", icon: "🌿", glyph: '<path d="M12 3 4 7v10l8 4 8-4V7l-8-4z" /><path d="M4 7l8 4 8-4M12 11v10" />', label: "Sandbox", desc: "Isolated git worktree — Apply or Discard", ph: "Prototype safely in an isolated worktree…" },
];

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

/** How many comments the owner may put on one plan step, and how long each may be (A-030, A-031). */
export const NOTES_PER_STEP = 5;
export const NOTE_MAX = 300;

function cleanNote(text) {
  return String(text ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, NOTE_MAX).trim();
}

/** A copy of the notes with one more comment on step `index`. Returns the same array when the comment is refused. */
export function withStepNote(notes, index, text) {
  const note = cleanNote(text);
  const current = Array.isArray(notes[index]) ? notes[index] : [];
  if (!note || current.length >= NOTES_PER_STEP) return notes;
  const next = Array.from({ length: Math.max(notes.length, index + 1) }, (_, i) =>
    Array.isArray(notes[i]) ? [...notes[i]] : [],
  );
  next[index] = [...current, note];
  return next;
}

/** A copy of the notes without comment `n` on step `index`. */
export function withoutStepNote(notes, index, n) {
  return Array.from({ length: notes.length }, (_, i) => {
    const list = Array.isArray(notes[i]) ? notes[i] : [];
    return i === index ? list.filter((_, k) => k !== n) : [...list];
  });
}

/**
 * The prompt that runs plan step `index` (0-based). The owner's comments on that step follow the step, in order.
 * A step with no comments gets the same prompt it always had.
 */
export function stepPrompt(index, steps, title, notes = []) {
  const head = `Execute step ${index + 1}/${steps.length} of our approved plan (${title || "Plan"}): ${steps[index]}`;
  const own = Array.isArray(notes[index]) ? notes[index] : [];
  if (!own.length) return head;
  return `${head}\n\nThe owner's comments on this step:\n${own.map((n) => `- ${n}`).join("\n")}`;
}

export function createChatModes({
  btnEl,
  barEl,
  promptEl,
  onSavePlan,
  onRunStep,
  onQueueSteps,
  onApplySandbox,
  onDiscardSandbox,
}) {
  const saved = localStorage.getItem("iris.chatMode") || (localStorage.getItem("iris.planMode") === "1" ? "plan" : "agent");
  let mode = CHAT_MODES.some((m) => m.id === saved) ? saved : "agent";
  let menuOpen = false;
  let draftTitle = "";
  let draftSteps = [];
  let nextIndex = 0;
  let draftNotes = []; // draftNotes[i] = the owner's comments on step i
  let editingNote = -1; // the step whose comment box is open, or -1
  let savedNote = "";
  let reviewSummary = "";
  let sandboxPatch = null; // { id, files, diff }
  let bannerDismissed = localStorage.getItem("iris.planBannerDismissed") === "1";

  const meta = () => CHAT_MODES.find((m) => m.id === mode) || CHAT_MODES[0];

  function syncButton() {
    const m = meta();
    if (btnEl) {
      btnEl.classList.toggle("on", mode !== "agent");
      btnEl.dataset.mode = mode;
      btnEl.setAttribute("aria-expanded", menuOpen ? "true" : "false");
      btnEl.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${m.glyph}</svg><span class="itLabel">${m.label}</span>`;
      btnEl.title = `${m.icon} ${m.label} Mode — ${m.desc}`;
    }
    if (promptEl) promptEl.placeholder = m.ph;
  }

  function renderMenu() {
    if (!menuOpen) return "";
    return (
      `<div class="modeMenu" role="menu" aria-label="Chat mode">` +
      CHAT_MODES.map(
        (m) =>
          `<button type="button" class="modeOpt${m.id === mode ? " on" : ""}" data-pm="pick" data-mode="${m.id}" role="menuitem">` +
          `<span class="moIcon">${m.icon}</span>` +
          `<span class="moText"><b>${m.label}</b><small>${esc(m.desc)}</small></span>` +
          `</button>`,
      ).join("") +
      `</div>`
    );
  }

  function noteCount(i) {
    return Array.isArray(draftNotes[i]) ? draftNotes[i].length : 0;
  }

  /** The owner's comments on one step, and the comment box when it is open. */
  function notesHtml(i) {
    const list = Array.isArray(draftNotes[i]) ? draftNotes[i] : [];
    const rows = list
      .map(
        (n, k) =>
          `<div class="planNote"><span>${esc(n)}</span>` +
          `<button type="button" class="planChipBtn" data-pm="noteDel" data-i="${i}" data-n="${k}" aria-label="Remove comment">✕</button></div>`,
      )
      .join("");
    const editor =
      editingNote === i
        ? `<div class="planNote edit"><input class="uxInput planNoteIn" maxlength="${NOTE_MAX}" placeholder="Comment on step ${i + 1}…">` +
          `<button type="button" class="planChipBtn primary" data-pm="noteSave" data-i="${i}">Save</button>` +
          `<button type="button" class="planChipBtn" data-pm="noteCancel">Cancel</button></div>`
        : "";
    return rows + editor;
  }

  function renderCard() {
    if (sandboxPatch) {
      const files = sandboxPatch.files?.length ? sandboxPatch.files.join(", ") : "modified files";
      return (
        `<div class="planCard sandbox">` +
        `<div class="planCardHead"><span>🌿 <b>Sandbox Diff Ready</b> (${esc(files)})</span>` +
        `<button type="button" class="planChipBtn" data-pm="sbDiscard" aria-label="Discard">✕</button></div>` +
        (sandboxPatch.diff
          ? `<pre class="sandboxPre">${esc(sandboxPatch.diff.slice(0, 1400))}</pre>`
          : "") +
        `<div class="planCardAct">` +
        `<button type="button" class="planChipBtn primary" data-pm="sbApply">✅ Apply to Repo</button>` +
        `<button type="button" class="planChipBtn" data-pm="sbDiscard">🗑 Discard</button>` +
        `</div></div>`
      );
    }
    if (draftSteps.length) {
      const remaining = draftSteps.length - nextIndex;
      const items = draftSteps
        .map(
          (s, i) =>
            `<div class="planStep${i < nextIndex ? " done" : i === nextIndex ? " next" : ""}">` +
            `<span>${i < nextIndex ? "✅" : `${i + 1}.`}</span><span>${esc(s)}</span>` +
            (noteCount(i) < NOTES_PER_STEP
              ? `<button type="button" class="planChipBtn" data-pm="noteAdd" data-i="${i}" aria-label="Comment on step ${i + 1}">💬</button>`
              : "") +
            `</div>` +
            notesHtml(i),
        )
        .join("");
      return (
        `<div class="planCard">` +
        `<div class="planCardHead"><span>📋 <b>Draft Plan</b> (${draftSteps.length} steps)${savedNote ? ` · ${esc(savedNote)}` : ""}</span>` +
        `<button type="button" class="planChipBtn" data-pm="clear" aria-label="Clear">✕</button></div>` +
        `<div class="planSteps">${items}</div>` +
        `<input id="planFeedbackIn" class="uxInput" placeholder="Optional feedback / constraints before running…" style="margin:6px 0">` +
        `<div class="planCardAct">` +
        `<button type="button" class="planChipBtn primary" data-pm="save">+ Add to BUILD_PLAN.md</button>` +
        (remaining > 0
          ? `<button type="button" class="planChipBtn" data-pm="next">▶ Run Step ${nextIndex + 1}/${draftSteps.length}</button>` +
            (remaining > 1 ? `<button type="button" class="planChipBtn primary" data-pm="all">✓ Proceed (${remaining})</button>` : "")
          : `<span class="planDoneTag">All steps sent</span>`) +
        `</div></div>`
      );
    }
    if (reviewSummary) {
      return (
        `<div class="planBanner">` +
        `<span>🔍 <b>Review complete</b> — ready to fix findings?</span>` +
        `<div style="display:flex;gap:6px">` +
        `<button type="button" class="planChipBtn primary" data-pm="fixReview">🛠 Fix findings</button>` +
        `<button type="button" class="planChipBtn" data-pm="clearReview">✕</button>` +
        `</div></div>`
      );
    }
    if (mode !== "agent" && !bannerDismissed) {
      const m = meta();
      return (
        `<div class="planBanner">` +
        `<span>${m.icon} <b>${m.label} Mode</b> — ${esc(m.desc)}</span>` +
        `<div style="display:flex;gap:6px">` +
        `<button type="button" class="planChipBtn" data-pm="agent">⚡ Back to Agent</button>` +
        `<button type="button" class="planChipBtn" data-pm="dismissBanner" aria-label="Dismiss">✕</button>` +
        `</div></div>`
      );
    }
    return "";
  }

  function render() {
    syncButton();
    if (!barEl) return;
    const html = `${renderMenu()}${renderCard()}`;
    barEl.hidden = !html;
    barEl.innerHTML = html;
  }

  function setMode(next) {
    if (!CHAT_MODES.some((m) => m.id === next)) return;
    mode = next;
    menuOpen = false;
    bannerDismissed = false;
    localStorage.removeItem("iris.planBannerDismissed");
    localStorage.setItem("iris.chatMode", mode);
    localStorage.setItem("iris.planMode", mode === "plan" ? "1" : "0");
    render();
  }

  btnEl?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    menuOpen = !menuOpen;
    render();
  });

  document.addEventListener("click", (ev) => {
    if (!menuOpen) return;
    if (barEl?.contains(ev.target) || btnEl?.contains(ev.target)) return;
    menuOpen = false;
    render();
  });

  barEl?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-pm]");
    if (!btn) return;
    const act = btn.dataset.pm;
    if (act === "pick") setMode(btn.dataset.mode);
    else if (act === "agent") setMode("agent");
    else if (act === "dismissBanner") {
      bannerDismissed = true;
      localStorage.setItem("iris.planBannerDismissed", "1");
      render();
    } else if (act === "clear") {
      draftSteps = [];
      draftTitle = "";
      nextIndex = 0;
      draftNotes = [];
      editingNote = -1;
      savedNote = "";
      render();
    } else if (act === "noteAdd") {
      editingNote = Number(btn.dataset.i);
      render();
      barEl.querySelector(".planNoteIn")?.focus();
    } else if (act === "noteSave") {
      const text = barEl.querySelector(".planNoteIn")?.value ?? "";
      draftNotes = withStepNote(draftNotes, editingNote, text);
      editingNote = -1;
      render();
    } else if (act === "noteCancel") {
      editingNote = -1;
      render();
    } else if (act === "noteDel") {
      draftNotes = withoutStepNote(draftNotes, Number(btn.dataset.i), Number(btn.dataset.n));
      render();
    } else if (act === "clearReview") {
      reviewSummary = "";
      render();
    } else if (act === "fixReview") {
      const findings = reviewSummary;
      reviewSummary = "";
      setMode("agent");
      onRunStep(`Fix the issues found in our code review:\n\n${findings.slice(0, 2000)}`);
    } else if (act === "save") {
      if (draftSteps.length) onSavePlan(draftTitle || "Brainstormed Plan", draftSteps);
    } else if (act === "next") {
      if (nextIndex >= draftSteps.length) return;
      const index = nextIndex++;
      setMode("agent");
      onRunStep(stepPrompt(index, draftSteps, draftTitle, draftNotes));
      render();
    } else if (act === "all") {
      const start = nextIndex;
      if (start >= draftSteps.length) return;
      nextIndex = draftSteps.length;
      setMode("agent");
      onQueueSteps(
        draftSteps.slice(start).map((_, i) => stepPrompt(start + i, draftSteps, draftTitle, draftNotes)),
      );
      render();
    } else if (act === "sbApply" && sandboxPatch) {
      const id = sandboxPatch.id;
      sandboxPatch = null;
      onApplySandbox(id);
      render();
    } else if (act === "sbDiscard" && sandboxPatch) {
      const id = sandboxPatch.id;
      sandboxPatch = null;
      onDiscardSandbox(id);
      render();
    }
  });

  render();

  return {
    getMode: () => mode,
    isPlan: () => mode === "plan",
    setMode,
    stageLabel() {
      const m = meta();
      if (mode === "plan") return "📋 Brainstorming plan (read-only)…";
      if (mode === "ask") return "💬 Answering (read-only)…";
      if (mode === "debug") return "🐞 Investigating root cause…";
      if (mode === "review") return "🔍 Auditing repo diff (read-only)…";
      if (mode === "sandbox") return "🌿 Running in isolated sandbox worktree…";
      return `${m.icon} Sending your prompt…`;
    },
    noteUserTopic(text) {
      if (mode === "plan" && text && !draftTitle) draftTitle = String(text).trim().slice(0, 80);
    },
    ingestReply(text, replyMode) {
      const activeMode = replyMode || mode;
      if (activeMode === "plan") {
        const parsed = parsePlanSteps(text);
        if (parsed.length >= 2) {
          draftSteps = parsed;
          nextIndex = 0;
          draftNotes = [];
          editingNote = -1;
          savedNote = "";
          render();
        }
      } else if (activeMode === "review" && text && String(text).trim().length > 40) {
        reviewSummary = String(text).trim();
        render();
      }
    },
    setSandboxResult(patch) {
      sandboxPatch = patch;
      render();
    },
    markSaved(count) {
      savedNote = `Added ${count} rows to BUILD_PLAN.md`;
      render();
    },
  };
}
