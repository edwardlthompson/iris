/**
 * Bot templates, schedule presets, and create/edit form markup for the Bots tab.
 */
export const escHtml = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export const SCHEDULE_PRESETS = [
  { label: "Manual only (no schedule)", cron: "" },
  { label: "Daily at 7:00 AM", cron: "0 7 * * *" },
  { label: "Daily at 8:00 AM", cron: "0 8 * * *" },
  { label: "Weekdays at 8:30 AM", cron: "30 8 * * 1-5" },
  { label: "Every 6 hours", cron: "0 */6 * * *" },
  { label: "Weekly Mon 9:00 AM", cron: "0 9 * * 1" },
];

export const BOT_TEMPLATES = [
  {
    name: "Morning AI Brief",
    mode: "chat",
    cron: "0 7 * * *",
    systemPrompt:
      "You are a sharp morning news analyst. Use web_search to verify today's top AI, tech, and dev headlines and summarize in 5 crisp bullets with links.",
    prompt: "Give me today's Morning AI & Tech Brief in 5 concise bullets.",
  },
  {
    name: "Daily Repo Patrol",
    mode: "repo",
    cron: "0 6 * * *",
    systemPrompt:
      "You are a careful software maintainer. Check repo health, tests, and hygiene without making destructive changes.",
    prompt: "Run a quick repo health check (git status, lint/typecheck) and summarize anything that needs attention.",
  },
  {
    name: "Quick Chat",
    mode: "chat",
    cron: "",
    systemPrompt:
      "You are a witty, direct, super-capable assistant with web search. Answer concisely and skip fluff.",
    prompt: "",
  },
  {
    name: "Deep Analyst",
    mode: "chat",
    cron: "",
    systemPrompt:
      "You are a rigorous research & strategy analyst. Verify facts with web_search and lay out clear tradeoffs.",
    prompt: "",
  },
];

/**
 * The bot_save_bundle message for the create/edit form. `schedule` is null for a manual bot. `deleteScheduleId`
 * names the schedule to remove when the schedule was switched off. The host needs a name on every schedule.
 */
export function botSaveBundle({ id, form, sched, cron, taskPrompt, notifyOn }) {
  const bot = { ...(id ? { id } : {}), ...form };
  const schedule = cron
    ? { ...(sched?.id ? { id: sched.id } : {}), name: form.name, cron, prompt: taskPrompt, notifyOn, enabled: true }
    : null;
  return { bot, schedule, deleteScheduleId: sched?.id && !cron ? sched.id : null };
}

export function cronLabel(cron) {
  if (!cron) return "Manual";
  return SCHEDULE_PRESETS.find((p) => p.cron === cron)?.label || cron;
}

export function fmtTime(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function renderBotForm(editing, ladderModels) {
  const b = editing.bot;
  const s = editing.sched;
  const currentCron = s?.cron || "";
  const isPreset = SCHEDULE_PRESETS.some((p) => p.cron === currentCron);
  const modelOpts = [
    `<option value="">Auto (Best benchmark model)</option>`,
    ...ladderModels.map(
      (m) =>
        `<option value="${escHtml(m.modelId)}"${b.model === m.modelId ? " selected" : ""}>${escHtml(m.name)} (${escHtml(m.archetype)} · ${m.score}${m.costOutPerM != null ? ` · $${m.costOutPerM}/M` : ""})</option>`,
    ),
  ].join("");
  const presetOpts = [
    ...SCHEDULE_PRESETS.map(
      (p) =>
        `<option value="${escHtml(p.cron)}"${currentCron === p.cron ? " selected" : ""}>${escHtml(p.label)}</option>`,
    ),
    `<option value="__custom__"${currentCron && !isPreset ? " selected" : ""}>Custom cron…</option>`,
  ].join("");
  return (
    `<div class="botsForm">` +
    `<div class="botsSheetHandle" aria-hidden="true"></div>` +
    `<div class="botsFormHead">` +
    `<button type="button" class="botsBtn botsBackBtn" data-bt="cancel" aria-label="Back">←</button>` +
    `<h3>${editing.isNew ? "New Bot" : `Edit ${escHtml(b.name)}`}</h3>` +
    `</div>` +
    `<div class="botsFormBody">` +
    `<label>Name<input id="btName" value="${escHtml(b.name || "")}" placeholder="e.g. Morning AI Brief"></label>` +
    `<label>Persona / Instructions<textarea id="btSys" rows="3" placeholder="How should this bot behave?">${escHtml(b.systemPrompt || "")}</textarea></label>` +
    `<label>Model<select id="btModel">${modelOpts}</select></label>` +
    `<label>Mode<select id="btMode"><option value="chat"${b.mode !== "repo" ? " selected" : ""}>Chat & Web Search (no repo access)</option><option value="repo"${b.mode === "repo" ? " selected" : ""}>Repo Agent (can read/edit/run tools)</option></select></label>` +
    `<label>Schedule<select id="btPreset">${presetOpts}</select></label>` +
    `<label id="btCustomWrap" ${currentCron && !isPreset ? "" : "hidden"}>Custom 5-field cron<input id="btCron" value="${escHtml(currentCron)}" placeholder="0 7 * * *"></label>` +
    `<label>Scheduled task prompt (if scheduled)<input id="btTask" value="${escHtml(s?.prompt || "")}" placeholder="What should it run on schedule?"></label>` +
    `<label>Notify<select id="btNotify"><option value="always"${s?.notifyOn !== "error" ? " selected" : ""}>Always notify when done</option><option value="error"${s?.notifyOn === "error" ? " selected" : ""}>Only notify on errors</option></select></label>` +
    `</div>` +
    `<div class="botsFormFoot">` +
    `<button type="button" class="botsPrimaryBtn" data-bt="save">Save Bot</button>` +
    `<button type="button" class="botsBtn" data-bt="cancel">Cancel</button>` +
    `</div></div>`
  );
}
