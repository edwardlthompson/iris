/**
 * Bot templates, schedule presets, and create/edit form markup for the Bots tab.
 */
import { botTierChecklistHtml } from "./bots-tier-checklist.js";
import { recurrenceFromCron } from "./schedule-picker-model.js";
import { schedulePickerHtml } from "./schedule-picker.js";
import { sheetHeadHtml } from "./ui-primitives.js";

export const escHtml = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export const SCHEDULE_PRESETS = [
  { label: "Manual only (no schedule)", cron: "" },
  { label: "Every 15 minutes", cron: "*/15 * * * *" },
  { label: "Every 30 minutes", cron: "*/30 * * * *" },
  { label: "Every hour", cron: "0 * * * *" },
  { label: "Every 2 hours", cron: "0 */2 * * *" },
  { label: "Every 4 hours", cron: "0 */4 * * *" },
  { label: "Every 6 hours", cron: "0 */6 * * *" },
  { label: "Every 12 hours", cron: "0 */12 * * *" },
  { label: "Daily at 6:00 AM", cron: "0 6 * * *" },
  { label: "Daily at 7:00 AM", cron: "0 7 * * *" },
  { label: "Daily at 8:00 AM", cron: "0 8 * * *" },
  { label: "Daily at 9:00 AM", cron: "0 9 * * *" },
  { label: "Daily at 6:00 PM", cron: "0 18 * * *" },
  { label: "Weekdays at 8:30 AM", cron: "30 8 * * 1-5" },
  { label: "Weekdays at 5:00 PM", cron: "0 17 * * 1-5" },
  { label: "Weekends at 9:00 AM", cron: "0 9 * * 0,6" },
  { label: "Weekly Mon 9:00 AM", cron: "0 9 * * 1" },
  { label: "Weekly Fri 5:00 PM", cron: "0 17 * * 5" },
  { label: "First day of every month at 9:00 AM", cron: "0 9 1 * *" },
  { label: "Every January 1 at 9:00 AM", cron: "0 9 1 1 *" },
];

/** The option that opens the Google Calendar style picker. Its value is never a cron expression. */
export const PICKER_OPTION = { value: "__picker__", label: "Build a repeat… (calendar picker)" };
export const CUSTOM_OPTION = { value: "__custom__", label: "Advanced: type a cron code…" };

/**
 * The Schedule select's options and the value to select. A cron that matches a preset selects that preset. One the picker
 * can show selects the picker. Anything else selects the custom cron box.
 */
export function scheduleSelectState(currentCron, { includeManual = true } = {}) {
  const cron = String(currentCron || "");
  const presets = SCHEDULE_PRESETS.filter((p) => includeManual || p.cron);
  let selected = "";
  if (SCHEDULE_PRESETS.some((p) => p.cron === cron)) selected = cron;
  else if (recurrenceFromCron(cron)) selected = PICKER_OPTION.value;
  else selected = CUSTOM_OPTION.value;
  const opts = [
    ...presets.map(
      (p) => `<option value="${escHtml(p.cron)}"${selected === p.cron ? " selected" : ""}>${escHtml(p.label)}</option>`,
    ),
    `<option value="${PICKER_OPTION.value}"${selected === PICKER_OPTION.value ? " selected" : ""}>${escHtml(PICKER_OPTION.label)}</option>`,
    `<option value="${CUSTOM_OPTION.value}"${selected === CUSTOM_OPTION.value ? " selected" : ""}>${escHtml(CUSTOM_OPTION.label)}</option>`,
  ].join("");
  return { opts, selected };
}

/** The four approval levels a bot can run at. The names match the coding chat's. */
export const APPROVAL_OPTIONS = [
  { value: "turbo", label: "Turbo (YOLO)" },
  { value: "auto", label: "Auto" },
  { value: "ask", label: "Ask" },
  { value: "ultra", label: "Ultra safe" },
];

/**
 * A bot's highest tier. Auto (the default) lets Stage 1 pick by how hard the prompt is, using any tier switched on in
 * the checklist below. A named tier is a limit: a harder prompt still gets the best model in that tier, no higher.
 */
export const REPLY_TIER_OPTIONS = [
  { value: "auto", label: "Auto — pick by difficulty (any tier checked below)" },
  { value: "savings", label: "Savings only — cheapest models, even for hard prompts" },
  { value: "balanced", label: "Up to Balanced — never Expensive" },
  { value: "expensive", label: "Expensive — always start with the top models" },
];

export const SEARCH_FOCUS_OPTIONS = [
  { value: "web", label: "Web (general)" },
  { value: "academic", label: "Academic (papers & docs)" },
  { value: "finance", label: "Finance (filings & markets)" },
  { value: "social", label: "Social (forums & discussions)" },
  { value: "code", label: "Code (repos & API docs)" },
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
export function botSaveBundle({ id, form, sched, cron, taskPrompt, notifyOn, runOnCloud }) {
  const bot = { ...(id ? { id } : {}), ...form };
  const schedule = cron
    ? {
        ...(sched?.id ? { id: sched.id } : {}),
        name: form.name,
        cron,
        prompt: taskPrompt,
        notifyOn,
        enabled: true,
        // Run on cloud rides with the schedule (BUILD_PLAN #27). Off unless the box is ticked.
        runOnCloud: runOnCloud === true,
        ...(sched?.timezone ? { timezone: sched.timezone } : {}),
        ...(sched?.maxRetries != null ? { maxRetries: sched.maxRetries } : {}),
        ...(sched?.timeoutSec != null ? { timeoutSec: sched.timeoutSec } : {}),
        ...(sched?.priority ? { priority: sched.priority } : {}),
        ...(sched?.snoozedUntil != null ? { snoozedUntil: sched.snoozedUntil } : {}),
        ...(sched?.muted != null ? { muted: sched.muted } : {}),
      }
    : null;
  return { bot, schedule, deleteScheduleId: sched?.id && !cron ? sched.id : null };
}

export function cronLabel(cron) {
  if (!cron) return "Manual";
  const preset = SCHEDULE_PRESETS.find((p) => p.cron === cron)?.label;
  if (preset) return preset;
  const m = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+([0-6*])$/.exec(String(cron).trim());
  if (m) {
    const min = Number(m[1]);
    const hr = Number(m[2]);
    const dow = m[3];
    const h12 = hr % 12 === 0 ? 12 : hr % 12;
    const ampm = hr < 12 ? "AM" : "PM";
    const time = `${h12}:${String(min).padStart(2, "0")} ${ampm}`;
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return dow === "*" ? `Daily at ${time}` : `${days[Number(dow)]} at ${time}`;
  }
  return cron;
}

export function fmtTime(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  try {
    return new Date(n)
      .toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
      .replace(/\s*·\s*/g, " ");
  } catch {
    return "";
  }
}

/**
 * The Skills block of a bot's settings: a "Select all" switch over one checkbox chip per SKILL.md. A chip is on when the
 * bot already lists that skill. Returns "" when there are no skills to show.
 */
export function botSkillsFieldHtml(availableSkills = [], attached = []) {
  if (!availableSkills.length) return "";
  const have = new Set(Array.isArray(attached) ? attached : []);
  const onCount = availableSkills.filter((sk) => have.has(sk.name)).length;
  const allOn = onCount === availableSkills.length;
  const chips = availableSkills
    .map((sk) => {
      const on = have.has(sk.name);
      return (
        `<label class="btSkillChip" title="${escHtml(sk.description || "")}">` +
        `<input type="checkbox" data-bt-skill="${escHtml(sk.name)}"${on ? " checked" : ""}> ${escHtml(sk.name)}</label>`
      );
    })
    .join("");
  return (
    `<details class="btCollapse bfCard" id="btSkillsField">` +
    `<summary class="btCollapseSum">` +
    `<span class="btCollapseIcon" aria-hidden="true">🧩</span>` +
    `<span class="btCollapseMain"><span class="btSkillsLabel">Skills</span>` +
    `<span class="btCollapseHint">Tap to pick which SKILL.md packs this bot uses</span></span>` +
    `<span class="btCollapseCount" id="btSkillsCount">${onCount} / ${availableSkills.length}</span>` +
    `<span class="btCollapseChev" aria-hidden="true">▸</span>` +
    `</summary>` +
    `<div class="btCollapseBody">` +
    `<div class="btSkillsHead"><span class="botsFormHint">Toggle individual skills below</span>` +
    `<label class="btSkillsAll"><input type="checkbox" id="btSkillsAll"${allOn ? " checked" : ""}> Select all</label></div>` +
    `<div class="btSkillsGrid">${chips}</div>` +
    `</div></details>`
  );
}

/**
 * The skills ticked in the open form. Undefined when the skill grid is not on screen (no skills loaded yet), so the save
 * leaves the saved list alone. An empty array is a real choice: every chip was unticked.
 *
 * A saved skill with no chip on screen is kept. A skill lives in one repo's folder, so it drops off the grid whenever the
 * locked repo changes. Saving the form must not unlearn it.
 */
export function readSkillChoices(root, saved = []) {
  if (!root?.querySelector?.("#btSkillsField")) return undefined;
  const checked = [...root.querySelectorAll("[data-bt-skill]:checked")].map((x) => x.getAttribute("data-bt-skill"));
  const shown = new Set([...root.querySelectorAll("[data-bt-skill]")].map((x) => x.getAttribute("data-bt-skill")));
  const hidden = (Array.isArray(saved) ? saved : []).filter((name) => !shown.has(name));
  return [...checked, ...hidden];
}

/**
 * The repos a chat or scheduled bot may reach, one checkbox each, with Select all and Select none. A bot with no saved
 * list reaches every repo, so every box starts ticked. Returns "" when there are no repos to show.
 */
export function botRepoAccessFieldHtml(repoNames = [], saved) {
  const names = Array.isArray(repoNames) ? [...new Set(repoNames.filter(Boolean))] : [];
  if (!names.length) return "";
  const have = Array.isArray(saved) ? new Set(saved) : null;
  const onCount = have ? names.filter((n) => have.has(n)).length : names.length;
  const chips = names
    .map((name) => {
      const on = !have || have.has(name);
      return (
        `<label class="btSkillChip">` +
        `<input type="checkbox" data-bt-repo="${escHtml(name)}"${on ? " checked" : ""}> ${escHtml(name)}</label>`
      );
    })
    .join("");
  return (
    `<details class="btCollapse bfSubCollapse" id="btRepoAccessField">` +
    `<summary class="btCollapseSum">` +
    `<span class="btCollapseIcon" aria-hidden="true">🗂️</span>` +
    `<span class="btCollapseMain"><span class="btSkillsLabel">Repos it can reach</span>` +
    `<span class="btCollapseHint">Limit which local repos this bot may inspect</span></span>` +
    `<span class="btCollapseCount" id="btRepoCount">${onCount === names.length ? "All" : onCount} / ${names.length}</span>` +
    `<span class="btCollapseChev" aria-hidden="true">▸</span>` +
    `</summary>` +
    `<div class="btCollapseBody">` +
    `<div class="btSkillsHead"><span class="botsFormHint">Chat and scheduled bots reach only the repos ticked here.</span>` +
    `<span class="btRepoAccessBtns">` +
    `<button type="button" class="botsBtn" data-bt="repoAll">Select all</button> ` +
    `<button type="button" class="botsBtn" data-bt="repoNone">Select none</button></span></div>` +
    `<div class="btSkillsGrid">${chips}</div>` +
    `</div></details>`
  );
}

/**
 * The repos ticked in the open form. Undefined when the repo grid is not on screen, so the save keeps the saved list.
 * Null when every repo is ticked and no saved repo is hidden, which saves as "every repo" so a repo added later is reached
 * too. Otherwise the ticked
 * names, plus any saved name with no box on screen (a repo that is not cloned right now) so the save does not drop it.
 */
export function readRepoAccess(root, saved) {
  if (!root?.querySelector?.("#btRepoAccessField")) return undefined;
  const boxes = [...root.querySelectorAll("[data-bt-repo]")];
  const shown = new Set(boxes.map((x) => x.getAttribute("data-bt-repo")));
  const hidden = (Array.isArray(saved) ? saved : []).filter((name) => !shown.has(name));
  if (boxes.length && boxes.every((x) => x.checked) && !hidden.length) return null;
  const checked = boxes.filter((x) => x.checked).map((x) => x.getAttribute("data-bt-repo"));
  return [...checked, ...hidden];
}

/**
 * The repo scope a bot saves with. A Repo Agent with no repo pinned and every repo ticked saves as "all": it reaches
 * every repo at its own level. Any other Repo Agent stays "locked" to the repo chosen in Iris. A chat bot saves as "locked"
 * too, which the host ignores for a chat bot.
 */
export function repoScopeForSave({ mode, repoName, repoAccess }) {
  return mode === "repo" && !repoName && repoAccess === null ? "all" : "locked";
}

/**
 * The repo choices for a repo bot: the repo chosen in Iris first, then each local checkout. A pinned repo that is no
 * longer in the list stays as an option, so an edit never drops it silently.
 */
export function repoPickOptionsHtml(repoNames = [], pinned = "") {
  const names = Array.isArray(repoNames) ? repoNames.filter(Boolean) : [];
  const all = pinned && !names.includes(pinned) ? [...names, pinned] : names;
  return (
    `<option value=""${pinned ? "" : " selected"}>The repo I chose in Iris</option>` +
    all
      .map((n) => `<option value="${escHtml(n)}"${pinned === n ? " selected" : ""}>${escHtml(n)}</option>`)
      .join("")
  );
}

/**
 * The Edit other repos switch of a Repo Agent. Off keeps every edit in the repo chosen above. On lets the bot edit any
 * other repo on this PC, still under its approval level. Hidden for a chat bot, which never edits.
 */
function editOtherReposFieldHtml(bot) {
  return (
    `<div class="btEditOtherField" id="btEditOtherWrap"${bot.mode === "repo" ? "" : " hidden"}>` +
    `<label class="btSkillChip"><input type="checkbox" id="btEditOther"${bot.editOtherRepos === true ? " checked" : ""}> Edit other repos too</label>` +
    `<p class="botsFormHint">Off, this Repo Agent edits only the repo chosen above. On, it can also edit any other repo on this PC, under its approval level.</p>` +
    `</div>`
  );
}

/**
 * The Run on cloud switch of a schedule (BUILD_PLAN #27). On, a scheduled run takes a Cloud-mode path: the same route,
 * lock and daily cap as a Cloud prompt. Off, it runs as it always has. Only a scheduled bot uses it.
 */
function runOnCloudFieldHtml(sched) {
  return (
    `<div class="btRunOnCloudField">` +
    `<label class="btSkillChip"><input type="checkbox" id="btRunOnCloud"${sched?.runOnCloud === true ? " checked" : ""}> Run on cloud</label>` +
    `<p class="botsFormHint">Scheduled runs only. On, this run takes a Cloud mode path, under the same daily cap as a Cloud prompt. Off, it runs on this PC as before.</p>` +
    `</div>`
  );
}

/** Format remaining monthly cap text for a bot card (S87-02). Empty string when uncapped. */
export function botCapRemainingLabel(bot, spentUsd = 0) {
  const cap = Number(bot?.monthlyCapUsd);
  if (!Number.isFinite(cap) || cap <= 0) return "";
  const spent = Math.max(0, Number(spentUsd) || 0);
  if (spent >= cap) return `held by budget ($${cap.toFixed(2)} cap)`;
  return `$${(cap - spent).toFixed(2)} left of $${cap.toFixed(2)}`;
}

/** Parse `#btMonthlyCap`: blank clears (`null`), positive finite number saves, invalid returns `undefined`. */
export function parseMonthlyCapInput(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export const REMIT_TOOL_KINDS = ["read", "search", "write", "shell", "browser", "peer", "ledger"];

/** Seven-column job-description remit step shown in bot creation/edit (S87-09). */
export function botJobDescriptionHtml(remit = {}) {
  const kinds = new Set(Array.isArray(remit?.allowedToolKinds) ? remit.allowedToolKinds : ["read", "search"]);
  const chips = REMIT_TOOL_KINDS.map(
    (k) =>
      `<label class="btSkillChip"><input type="checkbox" data-bt-remit-kind="${k}"${kinds.has(k) ? " checked" : ""}> ${k}</label>`,
  ).join("");
  const summary = remit?.brief ? "Configured" : "Optional";
  return (
    `<details class="btCollapse bfCard" id="btRemitDetails">` +
    `<summary class="btCollapseSum">` +
    `<span class="btCollapseIcon" aria-hidden="true">📋</span>` +
    `<span class="btCollapseMain"><span class="btSkillsLabel">Job description (remit)</span>` +
    `<span class="btCollapseHint">7-column brief, tools, trigger &amp; done check</span></span>` +
    `<span class="btCollapseCount">${summary}</span>` +
    `<span class="btCollapseChev" aria-hidden="true">▸</span>` +
    `</summary>` +
    `<div class="btCollapseBody">` +
    `<fieldset id="btRemitStep" class="btRemitStep">` +
    `<legend class="btVisOnly">Job description (remit)</legend>` +
    `<label>📝 1. Brief (max 400 chars)<textarea id="btRemitBrief" rows="2" maxlength="400" placeholder="What is this bot responsible for?">${escHtml(remit?.brief || "")}</textarea></label>` +
    `<div class="btSkillsField"><span class="btSkillsLabel">🧰 2. Allowed tool kinds</span><div class="btSkillsGrid">${chips}</div></div>` +
    `<label>🛡️ 3. Approval<select id="btRemitApproval">${APPROVAL_OPTIONS.map((o) => `<option value="${o.value}"${(remit?.approval || "ask") === o.value ? " selected" : ""}>${escHtml(o.label)}</option>`).join("")}</select></label>` +
    `<label>⏰ 4. Trigger<input id="btRemitTrigger" value="${escHtml(remit?.trigger || "")}" placeholder="e.g. 0 7 * * * or manual"></label>` +
    `<label>🌍 5. Timezone<input id="btRemitTz" value="${escHtml(remit?.tz || "UTC")}" placeholder="e.g. America/New_York"></label>` +
    `<label>✅ 6. Done when<input id="btRemitDoneWhen" value="${escHtml(remit?.doneWhen || "")}" placeholder="How do we know the run succeeded?"></label>` +
    `<label>🔔 7. Notify / check<input id="btRemitCheck" value="${escHtml(remit?.check || "")}" placeholder="Verification check or notify rule"></label>` +
    `</fieldset>` +
    `</div></details>`
  );
}

/** Read the seven-column remit step from the open form; returns undefined when absent or blank. */
export function readJobDescription(root) {
  if (!root?.querySelector?.("#btRemitStep")) return undefined;
  const brief = root.querySelector("#btRemitBrief")?.value?.trim().slice(0, 400) || "";
  const allowedToolKinds = [...root.querySelectorAll("[data-bt-remit-kind]:checked")].map((el) =>
    el.getAttribute("data-bt-remit-kind"),
  );
  const approval = root.querySelector("#btRemitApproval")?.value || "ask";
  const trigger = root.querySelector("#btRemitTrigger")?.value?.trim() || "";
  const tz = root.querySelector("#btRemitTz")?.value?.trim() || "UTC";
  const doneWhen = root.querySelector("#btRemitDoneWhen")?.value?.trim() || "";
  const check = root.querySelector("#btRemitCheck")?.value?.trim() || "";
  if (!brief && !trigger && !doneWhen && !check) return undefined;
  return { brief, allowedToolKinds, approval, trigger, tz, doneWhen, check };
}

export function renderBotForm(editing, ladderModels, availableSkills = [], disabledTiers = [], repoNames = []) {
  const b = editing.bot;
  const s = editing.sched;
  const currentCron = s?.cron || "";
  const sched = scheduleSelectState(currentCron);
  const isPicker = sched.selected === PICKER_OPTION.value;
  const isCustom = sched.selected === CUSTOM_OPTION.value;
  const pickerRec = isPicker ? recurrenceFromCron(currentCron) : null;
  const modelOpts = [
    `<option value="">Auto (Best benchmark model)</option>`,
    ...ladderModels.map(
      (m) =>
        `<option value="${escHtml(m.modelId)}"${b.model === m.modelId ? " selected" : ""}>${escHtml(m.name)} (${escHtml(m.archetype)} · ${m.score}${m.costOutPerM != null ? ` · $${m.costOutPerM}/M` : ""})</option>`,
    ),
  ].join("");
  const approvalOpts = APPROVAL_OPTIONS.map(
    (o) =>
      `<option value="${o.value}"${(b.approval || "ask") === o.value ? " selected" : ""}>${escHtml(o.label)}</option>`,
  ).join("");
  const tierOpts = REPLY_TIER_OPTIONS.map(
    (o) =>
      `<option value="${o.value}"${(b.replyTier || "auto") === o.value ? " selected" : ""}>${escHtml(o.label)}</option>`,
  ).join("");
  const title = editing.isNew ? "New Bot" : b.name || "Bot settings";
  const head = sheetHeadHtml({
    title,
    back: true,
    subtitle: "Identity, model, skills, schedule & permissions",
  }).replaceAll("data-close", 'data-bt="cancel"');
  return (
    `<div class="botsForm">` +
    `<div class="botsSheetHandle" aria-hidden="true"></div>` +
    head +
    `<div class="botsFormBody">` +
    `<div class="uxGroupHead">Identity</div>` +
    `<div class="bfCard">` +
    `<label>🪪 Name<input id="btName" value="${escHtml(b.name || "")}" placeholder="e.g. Morning AI Brief"></label>` +
    `<label>📁 Folder (optional)<input id="btFolder" value="${escHtml(b.folder || "")}" placeholder="e.g. Work, Trading, Research"></label>` +
    `<label>💬 Persona / Instructions<textarea id="btSys" rows="3" placeholder="How should this bot behave?">${escHtml(b.systemPrompt || "")}</textarea></label>` +
    `</div>` +
    `<div class="uxGroupHead">Model &amp; Routing</div>` +
    `<div class="bfCard">` +
    `<label>🧠 Model<select id="btModel">${modelOpts}</select></label>` +
    `<label>🛠️ Mode<select id="btMode"><option value="chat"${b.mode !== "repo" ? " selected" : ""}>💬 Chat &amp; Web Search (no repo access)</option><option value="repo"${b.mode === "repo" ? " selected" : ""}>🧰 Repo Agent (can read/edit/run tools)</option></select></label>` +
    `<label id="btRepoWrap"${b.mode === "repo" ? "" : " hidden"}>📌 Which repo (a Repo Agent works only here)<select id="btRepo">` +
    repoPickOptionsHtml(repoNames, b.repoName) +
    `</select></label>` +
    editOtherReposFieldHtml(b) +
    botRepoAccessFieldHtml(repoNames, b.repoAccess) +
    `<label>🛡️ Approval<select id="btApproval">${approvalOpts}</select></label>` +
    `<p class="botsFormHint">Ask keeps repos read-only (Local Files still save automatically via file blocks — no Plan/Agent switch needed). Auto/Turbo allow repo edits unless overridden in Chat.</p>` +
    `<label>📶 Highest tier this bot may use<select id="btTier">${tierOpts}</select></label>` +
    `<p class="botsFormHint">Iris picks the best model that fits each prompt's difficulty within this ceiling.</p>` +
    botTierChecklistHtml(disabledTiers) +
    `<div class="bfSplit2">` +
    `<label>🌐 Web search<select id="btWeb"><option value="on"${b.webSearch === false ? "" : " selected"}>On</option><option value="off"${b.webSearch === false ? " selected" : ""}>Off</option></select></label>` +
    `<label>🎯 Search focus<select id="btSearchFocus">${SEARCH_FOCUS_OPTIONS.map((o) => `<option value="${o.value}"${(b.searchFocus || "web") === o.value ? " selected" : ""}>${escHtml(o.label)}</option>`).join("")}</select></label>` +
    `</div>` +
    `<label>🧩 Capability profile<select id="btProfile">` +
    `<option value="research"${!b.profile || b.profile === "research" ? " selected" : ""}>📚 Research &amp; Docs</option>` +
    `<option value="analyst"${b.profile === "analyst" ? " selected" : ""}>📊 Data Analyst (Python/Node)</option>` +
    `<option value="repo_watcher"${b.profile === "repo_watcher" ? " selected" : ""}>👀 Repo Watcher (Read-Only)</option>` +
    `<option value="full"${b.profile === "full" ? " selected" : ""}>⚙️ Full Agent (Worktree + MCP)</option>` +
    `</select></label>` +
    `<label>💸 Monthly spend cap (USD, optional)<input id="btMonthlyCap" type="number" min="0.01" step="0.01" value="${b.monthlyCapUsd != null ? escHtml(String(b.monthlyCapUsd)) : ""}" placeholder="No cap (leave blank to clear)"></label>` +
    `</div>` +
    (availableSkills.length ? `<div class="uxGroupHead">Skills</div>${botSkillsFieldHtml(availableSkills, b.skills)}` : "") +
    `<div class="uxGroupHead">Schedule &amp; Notifications</div>` +
    `<div class="bfCard">` +
    `<label>⏰ Schedule<select id="btPreset">${sched.opts}</select></label>` +
    schedulePickerHtml({
      id: "btPicker",
      cronId: "btPickedCron",
      rec: pickerRec || undefined,
      hidden: !isPicker,
    }) +
    `<label id="btCustomWrap" ${isCustom ? "" : "hidden"}>🧮 Advanced cron code (only for patterns the picker can't show)<input id="btCron" value="${escHtml(isCustom ? currentCron : "")}" placeholder="0 7 * * *"></label>` +
    `<label>📝 Scheduled task prompt (if scheduled)<input id="btTask" value="${escHtml(s?.prompt || "")}" placeholder="What should it run on schedule?"></label>` +
    runOnCloudFieldHtml(s) +
    `<label>🔔 Notify<select id="btNotify">` +
    `<option value="always"${!s?.notifyOn || s?.notifyOn === "always" ? " selected" : ""}>Always notify when done</option>` +
    `<option value="change"${s?.notifyOn === "change" ? " selected" : ""}>Only notify if output changed</option>` +
    `<option value="error"${s?.notifyOn === "error" ? " selected" : ""}>Only notify on errors</option>` +
    `</select></label>` +
    `<details class="btCollapse bfSubCollapse">` +
    `<summary class="btCollapseSum">` +
    `<span class="btCollapseIcon" aria-hidden="true">⚙️</span>` +
    `<span class="btCollapseMain"><span class="btSkillsLabel">Limits &amp; timezone</span>` +
    `<span class="btCollapseHint">Retries, timeout, priority &amp; IANA timezone</span></span>` +
    `<span class="btCollapseChev" aria-hidden="true">▸</span>` +
    `</summary>` +
    `<div class="btCollapseBody">` +
    `<label>🌍 Schedule timezone (IANA, optional)<input id="btTimezone" value="${escHtml(s?.timezone || "")}" placeholder="e.g. America/New_York"></label>` +
    `<div class="bfSplit3">` +
    `<label>🔁 Max retries<input id="btMaxRetries" type="number" min="0" max="5" value="${s?.maxRetries != null ? escHtml(String(s.maxRetries)) : "1"}"></label>` +
    `<label>⏱️ Timeout (sec)<input id="btTimeoutSec" type="number" min="30" max="3600" value="${s?.timeoutSec != null ? escHtml(String(s.timeoutSec)) : "240"}"></label>` +
    `<label>🚩 Priority<select id="btPriority"><option value="normal"${!s?.priority || s?.priority === "normal" ? " selected" : ""}>Normal</option><option value="high"${s?.priority === "high" ? " selected" : ""}>High</option><option value="low"${s?.priority === "low" ? " selected" : ""}>Low</option></select></label>` +
    `</div></div></details>` +
    `</div>` +
    `<div class="uxGroupHead">Options</div>` +
    `<div class="bfCard btOptList">` +
    `<label class="btOptRow"><span class="uxMenuIcon" aria-hidden="true">🏠</span><span class="btOptText">Local models only</span><input type="checkbox" id="btLocalOnly"${b.localOnly ? " checked" : ""}></label>` +
    `<label class="btOptRow"><span class="uxMenuIcon" aria-hidden="true">⭐</span><span class="btOptText">Primary bot</span><input type="checkbox" id="btPrimary"${b.primary ? " checked" : ""}></label>` +
    `<label class="btOptRow"><span class="uxMenuIcon" aria-hidden="true">📌</span><span class="btOptText">Pinned</span><input type="checkbox" id="btPinned"${b.pinned ? " checked" : ""}></label>` +
    `<label class="btOptRow"><span class="uxMenuIcon" aria-hidden="true">🧭</span><span class="btOptText">Project Manager (orchestrator)</span><input type="checkbox" id="btOrchestrator"${b.isOrchestrator ? " checked" : ""}></label>` +
    `<label class="btOptRow"><span class="uxMenuIcon" aria-hidden="true">✨</span><span class="btOptText">Interactive OpenUI replies (charts, tables, cards)</span><input type="checkbox" id="btOpenUI"${b.openui !== false ? " checked" : ""}></label>` +
    `</div>` +
    `<div class="uxGroupHead">Remit</div>` +
    botJobDescriptionHtml(b.remit) +
    `</div>` +
    `<div class="botsFormFoot">` +
    `<button type="button" class="botsPrimaryBtn" data-bt="save">💾 Save Bot</button>` +
    `<button type="button" class="botsBtn" data-bt="connectors">🔌 Connectors &amp; MCP</button>` +
    `<button type="button" class="botsBtn" data-bt="projectChecks">✅ Project checks</button>` +
    (!editing.isNew && b.id
      ? `<button type="button" class="botsBtn danger" data-bt="delEditing" data-id="${escHtml(b.id)}">🗑️ Delete Bot</button>`
      : "") +
    `<button type="button" class="botsBtn" data-bt="cancel">Cancel</button>` +
    `</div></div>`
  );
}

/** The kinds of trigger a routine can have, in the order the form lists them. */
export const ROUTINE_KINDS = [
  { value: "schedule", label: "On a schedule" },
  { value: "watch", label: "When a web page changes" },
  { value: "github", label: "When GitHub has new activity" },
  { value: "file_change", label: "When a local file changes" },
  { value: "rss", label: "When an RSS / Atom / JSON feed updates" },
  { value: "webhook", label: "When an authenticated webhook fires" },
  { value: "git", label: "On a Git event (push / commit / CI)" },
  { value: "email", label: "When matching email arrives" },
  { value: "calendar", label: "Before a calendar event (ICS)" },
];

/** What counts as GitHub activity. The values match the host's GithubFilter type. */
export const ROUTINE_GITHUB_FILTERS = [
  { value: "any", label: "Any pull request or issue" },
  { value: "pr", label: "Pull requests" },
  { value: "issue", label: "Issues" },
  { value: "mention", label: "Mentions of me" },
];

const ROUTINE_OUTCOME_TEXT = {
  ran: "ran",
  judged_no: "its rule said no, so nothing ran",
  limited: "held back by a limit",
  error: "failed",
};

/** A routine's trigger in words. */
export function routineTriggerText(routine) {
  const t = routine?.trigger;
  if (t?.kind === "schedule") return `⏰ ${cronLabel(t.cron)}${t.timezone ? ` (${t.timezone})` : ""}`;
  if (t?.kind === "watch") return `🌐 Page changes: ${t.url}${t.selector ? ` [${t.selector}]` : t.jsonPath ? ` [${t.jsonPath}]` : ""}`;
  if (t?.kind === "github") {
    return `GitHub: ${ROUTINE_GITHUB_FILTERS.find((f) => f.value === t.filter)?.label || t.filter}`;
  }
  if (t?.kind === "file_change") return `📄 File changes: ${t.path}`;
  if (t?.kind === "rss") return `📰 Feed updates: ${t.url}`;
  if (t?.kind === "webhook") return `🪝 Webhook trigger${t.secret ? " (signed)" : ""}`;
  if (t?.kind === "git") return `🔀 Git event: ${t.event}`;
  if (t?.kind === "email") return `✉️ Email arrives${t.query ? `: ${t.query}` : ""}`;
  if (t?.kind === "calendar") return `📅 Calendar T-${t.leadMinutes ?? 15}m`;
  if (t?.kind === "chain") return `🔗 After routine ${t.routineId} finishes`;
  if (t?.kind === "tracker") return `🎫 Tracker (${t.source})${t.contains ? `: ${t.contains}` : ""}`;
  return "No trigger";
}

/** What started a run, in words for the run log. A chained run is named, so it is not taken for a schedule. */
export const ROUTINE_RUN_TRIGGER_TEXT = {
  schedule: "on schedule",
  manual: "run now",
  chain: "chained from another routine",
  git: "git event",
  github: "GitHub activity",
  tracker: "tracker event",
  webhook: "webhook",
  rss: "feed update",
  file_change: "file change",
  watch: "page change",
  email: "email",
  calendar: "calendar",
};

/** When the routine last ran, what started it, and what came of it. Its newest run record is last. */
export function routineLastRunText(routine) {
  const last = routine?.runs?.[routine.runs.length - 1];
  if (!last) return "Not run yet";
  const how = ROUTINE_RUN_TRIGGER_TEXT[last.trigger];
  const what = ROUTINE_OUTCOME_TEXT[last.outcome] || last.outcome;
  return `Last run ${fmtWhen(last.at)}${how ? ` (${how})` : ""}: ${what}`;
}

function fmtWhen(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

/** One routine as a card: its name, bot, trigger, last run, and the buttons that act on it. */
function routineCardHtml(routine, bots) {
  const bot = bots.find((b) => b.id === routine.botId);
  const id = escHtml(routine.id);
  return (
    `<div class="routineCard${routine.enabled === false ? " paused" : ""}">` +
    `<div class="rcName">${escHtml(routine.name)}${routine.enabled === false ? ` <span class="rcTag">Paused</span>` : ""}</div>` +
    `<div class="rcMeta">${escHtml(bot ? bot.name : "Bot removed")} · ${escHtml(routineTriggerText(routine))}</div>` +
    `<div class="rcMeta">${escHtml(routineLastRunText(routine))}</div>` +
    (routine.rule ? `<div class="rcMeta">Only when: ${escHtml(routine.rule)}</div>` : "") +
    `<div class="rcActions">` +
    `<button type="button" class="botsBtn" data-bt="routineRun" data-id="${id}">▶ Run now</button>` +
    `<button type="button" class="botsBtn" data-bt="routineEdit" data-id="${id}">Edit</button>` +
    `<button type="button" class="botsBtn danger" data-bt="routineDel" data-id="${id}">Delete</button>` +
    `</div></div>`
  );
}

/**
 * The routine form. `editing` is the routine being changed, or null for a new one. Each trigger's fields sit in a block
 * the change handler shows for that kind, and routineInputFromForm reads only the block for the chosen kind.
 */
export function routineFormHtml(editing, bots) {
  if (!bots.length) return `<p class="hint">Make a bot first. A routine runs one of your bots.</p>`;
  const r = editing || null;
  const trigger = r?.trigger || null;
  const kind = trigger?.kind || "schedule";
  const cron = trigger?.kind === "schedule" ? trigger.cron : "";
  const url = trigger?.kind === "watch" ? trigger.url : "";
  const filter = trigger?.kind === "github" ? trigger.filter : "any";
  const sched = scheduleSelectState(cron, { includeManual: false });
  const isPicker = sched.selected === PICKER_OPTION.value;
  const customCron = sched.selected === CUSTOM_OPTION.value ? cron : "";
  const enabled = r ? r.enabled !== false : true;
  const botOpts = bots
    .map((b) => `<option value="${escHtml(b.id)}"${b.id === r?.botId ? " selected" : ""}>${escHtml(b.name)}</option>`)
    .join("");
  const kindOpts = ROUTINE_KINDS.map(
    (o) => `<option value="${o.value}"${kind === o.value ? " selected" : ""}>${escHtml(o.label)}</option>`,
  ).join("");
  const filterOpts = ROUTINE_GITHUB_FILTERS.map(
    (o) => `<option value="${o.value}"${filter === o.value ? " selected" : ""}>${escHtml(o.label)}</option>`,
  ).join("");
  return (
    `<form id="routineForm" class="routineForm">` +
    `<input type="hidden" name="id" value="${escHtml(r?.id || "")}">` +
    `<label>Name<input name="name" id="rtName" maxlength="80" value="${escHtml(r?.name || "")}" placeholder="e.g. Check the release PR"></label>` +
    `<label>Bot<select name="botId" id="rtBot">${botOpts}</select></label>` +
    `<label>Starts when<select name="kind" id="rtKind">${kindOpts}</select></label>` +
    `<div data-rt-kind="schedule"${kind === "schedule" ? "" : " hidden"}>` +
    `<label>Schedule<select name="cron" id="rtCron">${sched.opts}</select></label>` +
    schedulePickerHtml({
      id: "rtPicker",
      cronId: "rtPickedCron",
      cronName: "pickedCron",
      rec: isPicker ? recurrenceFromCron(cron) || undefined : undefined,
      hidden: !isPicker,
    }) +
    `<label id="rtCustomWrap"${customCron ? "" : " hidden"}>Advanced cron code (only for patterns the picker can't show)<input name="customCron" value="${escHtml(customCron)}" placeholder="0 7 * * *"></label>` +
    `</div>` +
    `<div data-rt-kind="watch"${kind === "watch" ? "" : " hidden"}>` +
    `<label>Page address<input name="url" value="${escHtml(url)}" placeholder="https://example.com/page"></label>` +
    `<p class="hint">Checked at most every 15 minutes. Private and local addresses are refused.</p>` +
    `</div>` +
    `<div data-rt-kind="github"${kind === "github" ? "" : " hidden"}>` +
    `<label>GitHub activity<select name="filter">${filterOpts}</select></label>` +
    `</div>` +
    `<label>What the bot should do<textarea name="prompt" id="rtPrompt" rows="3" maxlength="4000" placeholder="e.g. Summarize what changed and what it means">${escHtml(r?.prompt || "")}</textarea></label>` +
    `<label>Only when (optional; a cheap model checks it first)<input name="rule" maxlength="500" value="${escHtml(r?.rule || "")}" placeholder="e.g. the PR is ready to merge"></label>` +
    `<label class="routineCheck"><input type="checkbox" name="enabled"${enabled ? " checked" : ""}> Turned on</label>` +
    `<div class="botsFormFoot">` +
    `<button type="submit" class="botsPrimaryBtn">${r ? "Save routine" : "Add routine"}</button>` +
    (r ? `<button type="button" class="botsBtn" data-bt="routineNew">Cancel edit</button>` : "") +
    `</div></form>`
  );
}

/** The Routines panel: the routines the owner has, then the form to add one or change the one being edited. */
export function routinesPanelHtml({ routines = [], bots = [], editing = null, loading = false } = {}) {
  const list = Array.isArray(routines) ? routines : [];
  const cards = loading
    ? `<p class="hint">Loading routines…</p>`
    : list.length
      ? list.map((r) => routineCardHtml(r, bots)).join("")
      : `<p class="hint">No routines yet. A routine has one of your bots run a task on a schedule, when a web page changes, or when GitHub has new activity.</p>`;
  return (
    `<div class="botsForm routinesPanel">` +
    `<div class="botsSheetHandle" aria-hidden="true"></div>` +
    `<div class="botsFormHead">` +
    `<button type="button" class="botsBtn botsBackBtn" data-bt="routinesBack" aria-label="Back to bots">←</button>` +
    `<h3>Routines</h3>` +
    `</div>` +
    `<div class="botsFormBody">` +
    `<div class="botsSecTitle">Your routines</div>` +
    `<div class="routinesList">${cards}</div>` +
    `<div class="botsSecTitle">${editing ? "Edit routine" : "New routine"}</div>` +
    routineFormHtml(editing, bots) +
    `</div></div>`
  );
}

/**
 * Reads the routine form's fields into the host's routine_save input, or says what is missing. `values` maps each field
 * name to its value, as FormData gives it, so an unticked box is absent. The host still checks everything it stores.
 */
export function routineInputFromForm(values = {}) {
  const field = (key) => String(values[key] ?? "").trim();
  const botId = field("botId");
  if (!botId) return { error: "Pick a bot for this routine." };
  const name = field("name");
  if (!name) return { error: "Give the routine a name." };
  const prompt = field("prompt");
  if (!prompt) return { error: "Tell the bot what to do." };
  const kind = field("kind");
  let trigger;
  if (kind === "schedule") {
    const choice = field("cron");
    const cron =
      choice === CUSTOM_OPTION.value
        ? field("customCron")
        : choice === PICKER_OPTION.value
          ? field("pickedCron")
          : choice;
    if (!cron) return { error: "Pick a schedule, or type a cron expression." };
    trigger = { kind: "schedule", cron };
  } else if (kind === "watch") {
    const url = field("url");
    if (!/^https?:\/\//i.test(url)) return { error: "The page address must start with http:// or https://." };
    trigger = { kind: "watch", url };
  } else if (kind === "github") {
    const filter = field("filter") || "any";
    if (!ROUTINE_GITHUB_FILTERS.some((f) => f.value === filter)) return { error: "Pick a GitHub activity filter." };
    trigger = { kind: "github", filter };
  } else {
    return { error: "Pick what starts this routine." };
  }
  const routine = { botId, name, prompt, trigger, enabled: Boolean(values.enabled) };
  const rule = field("rule");
  if (rule) routine.rule = rule;
  const id = field("id");
  if (id) routine.id = id;
  return { routine };
}

export const COMMUNITY_BOT_GALLERY = [
  {
    id: "gal-code-reviewer",
    category: "Coding",
    name: "PR & Diff Reviewer",
    tagline: "Finds bugs, race conditions, and missing tests in diffs.",
    mode: "repo",
    searchFocus: "code",
    folder: "Engineering",
    systemPrompt: "You are a senior staff engineer. Review code changes for correctness, edge cases, security, and test coverage. Be concise and cite exact lines.",
  },
  {
    id: "gal-paper-reader",
    category: "Research",
    name: "Academic Paper Analyst",
    tagline: "Breaks down arXiv papers, methods, and limitations.",
    mode: "chat",
    searchFocus: "academic",
    folder: "Research",
    systemPrompt: "You are a research scientist. Summarize methodology, key claims, empirical evidence, and limitations clearly with citations.",
  },
  {
    id: "gal-market-brief",
    category: "Finance",
    name: "Earnings & Filings Analyst",
    tagline: "Reads 10-Ks, earnings calls, and macro catalysts.",
    mode: "chat",
    searchFocus: "finance",
    folder: "Finance",
    systemPrompt: "You are an institutional equity analyst. Focus on unit economics, cash flow, guidance changes, and risk factors.",
  },
  {
    id: "gal-writing-editor",
    category: "Writing",
    name: "Crisp Prose Editor",
    tagline: "Tightens drafts, removes fluff, sharpens structure.",
    mode: "chat",
    searchFocus: "web",
    folder: "Writing",
    systemPrompt: "You are an editor. Preserve the author's voice while cutting wordiness, fixing flow, and highlighting weak claims.",
  },
  {
    id: "gal-sql-data",
    category: "Coding",
    name: "SQL & Data Analyst",
    tagline: "Writes clean SQL, schema designs, and query plans.",
    mode: "chat",
    searchFocus: "code",
    folder: "Engineering",
    systemPrompt: "You are a data engineer. Write idiomatic SQL, explain index/join trade-offs, and include edge-case checks.",
  },
  {
    id: "gal-lang-tutor",
    category: "Learning",
    name: "Language Immersion Tutor",
    tagline: "Conversational practice with gentle grammar notes.",
    mode: "chat",
    searchFocus: "web",
    folder: "Learning",
    systemPrompt: "You are a patient language tutor. Reply naturally in the target language, then give brief corrections in English.",
  },
];

/** Encode a bot (+ optional schedule) into a compact shareable URL. */
export function encodeBotShareLink(bot, schedule = null, originUrl = "") {
  const payload = {
    v: 1,
    bot: {
      name: String(bot?.name || "Shared Bot"),
      systemPrompt: String(bot?.systemPrompt || ""),
      mode: bot?.mode === "repo" ? "repo" : "chat",
      tier: bot?.tier || "auto",
      searchFocus: bot?.searchFocus || "web",
      folder: bot?.folder || "",
      skills: Array.isArray(bot?.skills) ? bot.skills : [],
    },
    schedule: schedule?.cron ? { cron: schedule.cron, prompt: schedule.prompt || "" } : null,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const base = originUrl && /^https?:/i.test(originUrl) ? originUrl.split("#")[0].split("?")[0] : "iris://bot";
  return base.startsWith("iris://") ? `${base}?data=${b64}` : `${base}#bot=${b64}`;
}

/** Decode a shared bot URL or hash fragment back into { bot, schedule }, or null if invalid. */
export function decodeBotShareLink(raw) {
  try {
    const s = String(raw || "").trim();
    const m = s.match(/(?:[#?&](?:bot|data)=)([A-Za-z0-9_-]+)/);
    const token = m ? m[1] : /^[A-Za-z0-9_-]{16,}$/.test(s) ? s : "";
    if (!token) return null;
    const pad = token.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((token.length + 3) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed?.bot?.name) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Parse & validate an imported community bot gallery pack JSON (B-049, #123). */
export function parseCommunityPackJson(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.bots) ? parsed.bots : [];
  return list
    .filter((b) => b && typeof b.name === "string" && b.name.trim())
    .map((b, i) => ({
      id: String(b.id || `pack-${Date.now().toString(36)}-${i}`).slice(0, 60),
      category: String(b.category || "Community").slice(0, 24),
      name: b.name.trim().slice(0, 60),
      tagline: String(b.tagline || "Imported community bot preset").slice(0, 140),
      mode: b.mode === "repo" ? "repo" : "chat",
      searchFocus: String(b.searchFocus || "web"),
      folder: String(b.folder || "Community").slice(0, 40),
      systemPrompt: String(b.systemPrompt || "").slice(0, 4000),
      version: String(b.version || "1.0.0").slice(0, 20),
      rating: typeof b.rating === "number" ? b.rating : null,
    }));
}

export function mergeCommunityGalleryPacks(builtIn = COMMUNITY_BOT_GALLERY, custom = []) {
  const byId = new Map();
  for (const item of builtIn) byId.set(item.id, item);
  for (const item of custom) if (item && item.id) byId.set(item.id, item);
  return [...byId.values()];
}

/** Render the Community Bot Gallery modal body. */
export function renderBotGalleryHtml(category = "All", customPacks = []) {
  const all = mergeCommunityGalleryPacks(COMMUNITY_BOT_GALLERY, customPacks);
  const cats = ["All", "Coding", "Research", "Finance", "Writing", "Learning", "Community"];
  const pills = cats
    .map(
      (c) =>
        `<button type="button" class="botsBtn${category === c ? " on" : ""}" data-gal-cat="${escHtml(c)}">${escHtml(c)}</button>`,
    )
    .join("");
  const items = all.filter((b) => category === "All" || b.category === category)
    .map(
      (b) =>
        `<div class="botGalCard" style="border:1px solid var(--border,#334);border-radius:8px;padding:10px;margin:8px 0">` +
        `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">` +
        `<strong>${escHtml(b.name)}</strong>` +
        `<button type="button" class="botsBtn" data-gal-add="${escHtml(b.id)}">+ Add</button>` +
        `</div>` +
        `<div class="hint" style="margin-top:4px">${escHtml(b.category)} · ${escHtml(b.tagline)}${b.rating ? ` · ★ ${escHtml(b.rating)}` : ""}${b.version ? ` · v${escHtml(b.version)}` : ""}</div>` +
        `</div>`,
    )
    .join("");
  return (
    `<h3>🏛 Community Bot Gallery</h3>` +
    `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">${pills}</div>` +
    `<div id="botGalList" style="max-height:48vh;overflow:auto">${items}</div>` +
    `<details style="margin-top:8px"><summary class="hint" style="cursor:pointer">+ Import Community Pack JSON</summary>` +
    `<textarea id="botGalPackJson" class="uxInput" rows="3" placeholder='{"bots":[{"name":"My Bot","category":"Community","tagline":"...","systemPrompt":"..."}]}' style="width:100%;margin-top:6px;box-sizing:border-box"></textarea>` +
    `<button type="button" class="botsBtn" id="botGalImportBtn" style="margin-top:4px">Import Pack</button></details>` +
    `<button type="button" class="opt sheetCloseBtn" data-gal-close style="margin-top:10px">Close</button>`
  );
}
