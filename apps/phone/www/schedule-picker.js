/**
 * The Google Calendar style schedule picker for bots and routines. It renders the repeat choice as form controls, keeps a
 * hidden cron field in step with them, and shows the plain-words summary. The forms read the hidden cron field on save.
 */
import {
  cronFromRecurrence,
  DAY_SHORT,
  everyFieldFor,
  DAY_NAMES,
  DEFAULT_RECURRENCE,
  describeRecurrence,
  formatClock,
  HOUR_STEPS,
  MINUTE_STEPS,
  MONTH_NAMES,
  normalizeDays,
  normalizeHours,
  pickerFieldsFor,
  REPEAT_OPTIONS,
} from "./schedule-picker-model.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The picker's markup. `id` is the picker's element id, `cronId` and `cronName` name its hidden cron field (the name is
 * optional, for forms that read FormData). `rec` is the starting choice; `hidden` hides the picker until a schedule picks
 * "Build a repeat".
 */
export function schedulePickerHtml({ id, cronId, cronName = "", rec = DEFAULT_RECURRENCE, hidden = false }) {
  const current = { ...DEFAULT_RECURRENCE, ...rec };
  const shown = pickerFieldsFor(current.repeat);
  const repeatOpts = REPEAT_OPTIONS.map(
    (o) => `<option value="${o.value}"${current.repeat === o.value ? " selected" : ""}>${esc(o.label)}</option>`,
  ).join("");
  const everyOpts = (steps, unit) =>
    steps
      .map((n) => `<option value="${n}"${Number(current.every) === n ? " selected" : ""}>${n} ${n === 1 ? unit : `${unit}s`}</option>`)
      .join("");
  const days = normalizeDays(current.days);
  const dayChips = DAY_SHORT.map(
    (short, d) =>
      `<label class="spDay"><input type="checkbox" data-sp="day" value="${d}"${days.includes(d) ? " checked" : ""}>` +
      `<span title="${DAY_NAMES[d]}">${short}</span></label>`,
  ).join("");
  const hours = normalizeHours(current.hours);
  const hourChips = Array.from({ length: 24 }, (_, h) => {
    const clock = formatClock(`${h}:00`);
    return (
      `<label class="spDay"><input type="checkbox" data-sp="hour" value="${h}"${hours.includes(h) ? " checked" : ""}>` +
      `<span title="${clock}">${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}</span></label>`
    );
  }).join("");
  const minuteOpts = Array.from({ length: 60 }, (_, n) => n)
    .map((n) => `<option value="${n}"${Number(current.minute) === n ? " selected" : ""}>:${String(n).padStart(2, "0")}</option>`)
    .join("");
  const domOpts = Array.from({ length: 31 }, (_, i) => i + 1)
    .map((n) => `<option value="${n}"${Number(current.dom) === n ? " selected" : ""}>${n}</option>`)
    .join("");
  const monthOpts = MONTH_NAMES.map(
    (name, i) => `<option value="${i + 1}"${Number(current.month) === i + 1 ? " selected" : ""}>${name}</option>`,
  ).join("");
  const block = (key, body) => `<div class="spBlock" data-sp-block="${key}"${shown[key] ? "" : " hidden"}>${body}</div>`;
  const cron = cronFromRecurrence(current) || "";
  return (
    `<div class="spPicker" id="${esc(id)}" data-sp-root${hidden ? " hidden" : ""}>` +
    `<label>Repeat<select data-sp="repeat">${repeatOpts}</select></label>` +
    block("everyMinutes", `<label>Every<select data-sp="everyMinutes">${everyOpts(MINUTE_STEPS, "minute")}</select></label>`) +
    block("everyHours", `<label>Every<select data-sp="everyHours">${everyOpts(HOUR_STEPS, "hour")}</select></label>`) +
    block("hours", `<p class="spLabel">Hours (tick each time it runs)</p><div class="spDays" role="group" aria-label="Hours of the day">${hourChips}</div>`) +
    block("minute", `<label>At minute<select data-sp="minute">${minuteOpts}</select></label>`) +
    block(
      "days",
      `<p class="spLabel">Days (none ticked means every day)</p><div class="spDays" role="group" aria-label="Days of the week">${dayChips}</div>`,
    ) +
    block("dom", `<label>Day of month<select data-sp="dom">${domOpts}</select></label>`) +
    block("month", `<label>Month<select data-sp="month">${monthOpts}</select></label>`) +
    block("time", `<label>Time<input type="time" data-sp="time" value="${esc(current.time)}"></label>`) +
    `<p class="spSummary" data-sp-summary>${esc(describeRecurrence(current))}</p>` +
    `<p class="spHint">Repeats until you turn it off.</p>` +
    `<input type="hidden" id="${esc(cronId)}"${cronName ? ` name="${esc(cronName)}"` : ""} value="${esc(cron)}" data-sp="cron">` +
    `</div>`
  );
}

/** Reads the picker's controls into a choice. Only the fields the repeat shows are read; the rest keep defaults. */
export function readPickerState(root) {
  const val = (key) => root.querySelector(`[data-sp="${key}"]`)?.value;
  const rec = {
    ...DEFAULT_RECURRENCE,
    repeat: val("repeat") || DEFAULT_RECURRENCE.repeat,
    every: Number(val(everyFieldFor(val("repeat") || ""))) || DEFAULT_RECURRENCE.every,
    time: val("time") || "",
    dom: Number(val("dom")) || DEFAULT_RECURRENCE.dom,
    month: Number(val("month")) || DEFAULT_RECURRENCE.month,
    days: [...root.querySelectorAll('[data-sp="day"]:checked')].map((e) => Number(e.value)),
    hours: normalizeHours([...root.querySelectorAll('[data-sp="hour"]:checked')].map((e) => Number(e.value))),
    minute: Number(val("minute")) || 0,
  };
  return rec;
}

/**
 * Brings the picker in line with its controls: shows the fields the repeat needs, writes the cron into the hidden field,
 * and updates the summary. An incomplete choice leaves the cron empty and says what is missing.
 */
export function syncSchedulePicker(root) {
  if (!root) return "";
  const rec = readPickerState(root);
  const shown = pickerFieldsFor(rec.repeat);
  for (const block of root.querySelectorAll("[data-sp-block]")) {
    block.hidden = !shown[block.dataset.spBlock];
  }
  const cron = cronFromRecurrence(rec) || "";
  const cronField = root.querySelector('[data-sp="cron"]');
  if (cronField) cronField.value = cron;
  const summary = root.querySelector("[data-sp-summary]");
  if (summary) summary.textContent = describeRecurrence(rec);
  return cron;
}
