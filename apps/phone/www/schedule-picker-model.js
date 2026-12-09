/**
 * The schedule picker's logic, with no DOM. It turns a Google Calendar style repeat choice (every N minutes or hours,
 * daily, weekdays, on chosen days of the week, monthly, yearly) into a standard 5-field cron expression, and reads a
 * cron expression back into that choice so an existing schedule opens in the picker.
 *
 * Only cron forms the host's matcher understands are produced: `*`, `*\/n`, `a-b`, comma lists and single numbers.
 * Hours and minutes use steps that divide evenly into their cycle, so `*\/n` repeats the same way every day.
 */

/** The repeat choices, in the order the picker lists them. */
export const REPEAT_OPTIONS = [
  { value: "minutes", label: "Every few minutes" },
  { value: "hourly", label: "Every few hours" },
  { value: "daily", label: "Daily" },
  { value: "weekdays", label: "Weekdays (Mon to Fri)" },
  { value: "weekends", label: "Weekends (Sat and Sun)" },
  { value: "weekly", label: "Weekly on chosen days" },
  { value: "chosenHours", label: "On chosen hours (tick the times)" },
  { value: "monthly", label: "Monthly on a day" },
  { value: "yearly", label: "Yearly on a date" },
];

/** Steps the picker offers for "every N minutes" and "every N hours". Each divides its cycle evenly. */
export const MINUTE_STEPS = [5, 10, 15, 20, 30];
export const HOUR_STEPS = [1, 2, 3, 4, 6, 8, 12];

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** The fields each repeat shows. The picker hides every other field. */
export function pickerFieldsFor(repeat) {
  switch (repeat) {
    case "minutes":
      return { everyMinutes: true };
    case "hourly":
      return { everyHours: true };
    case "weekly":
      return { days: true, time: true };
    case "chosenHours":
      return { hours: true, minute: true, days: true };
    case "monthly":
      return { dom: true, time: true };
    case "yearly":
      return { dom: true, month: true, time: true };
    case "daily":
    case "weekdays":
    case "weekends":
      return { time: true };
    default:
      return {};
  }
}

/** The control that holds the "every N" interval for a repeat, or "" when the repeat has none. */
export function everyFieldFor(repeat) {
  if (repeat === "minutes") return "everyMinutes";
  if (repeat === "hourly") return "everyHours";
  return "";
}

/** The default choice: daily at 9:00 AM. A picker opened without a schedule starts here. */
export const DEFAULT_RECURRENCE = {
  repeat: "daily",
  every: 1,
  time: "09:00",
  days: [1],
  dom: 1,
  month: 1,
  hours: [9],
  minute: 0,
};

/** Sorted, unique whole hours from 0 to 23. Anything else is dropped. */
export function normalizeHours(hours) {
  const list = Array.isArray(hours) ? hours : [];
  const clean = [...new Set(list.map(Number).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))];
  return clean.sort((a, b) => a - b);
}

/** "HH:MM" to whole hour and minute, or null when it is not a real time of day. */
export function parseTime(time) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? "").trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/**
 * A cron expression for the choice, or null when the choice is incomplete (a bad time, no day picked, an unknown
 * repeat, or an interval the picker does not offer).
 */
export function cronFromRecurrence(rec) {
  const repeat = rec?.repeat;
  const every = Number(rec?.every);
  if (repeat === "minutes") {
    return MINUTE_STEPS.includes(every) ? `*/${every} * * * *` : null;
  }
  if (repeat === "hourly") {
    return HOUR_STEPS.includes(every) ? `0 */${every} * * *` : null;
  }
  if (repeat === "chosenHours") {
    const hours = normalizeHours(rec?.hours);
    const minute = Number(rec?.minute);
    if (!hours.length || !Number.isInteger(minute) || minute < 0 || minute > 59) return null;
    const days = normalizeDays(rec?.days);
    return `${minute} ${hours.join(",")} * * ${days.length ? days.join(",") : "*"}`;
  }
  const t = parseTime(rec?.time);
  if (!t) return null;
  const at = `${t.minute} ${t.hour}`;
  switch (repeat) {
    case "daily":
      return `${at} * * *`;
    case "weekdays":
      return `${at} * * 1-5`;
    case "weekends":
      return `${at} * * 0,6`;
    case "weekly": {
      const days = normalizeDays(rec?.days);
      return days.length ? `${at} * * ${days.join(",")}` : null;
    }
    case "monthly": {
      const dom = Number(rec?.dom);
      return Number.isInteger(dom) && dom >= 1 && dom <= 31 ? `${at} ${dom} * *` : null;
    }
    case "yearly": {
      const dom = Number(rec?.dom);
      const month = Number(rec?.month);
      const ok = Number.isInteger(dom) && dom >= 1 && dom <= 31 && Number.isInteger(month) && month >= 1 && month <= 12;
      return ok ? `${at} ${dom} ${month} *` : null;
    }
    default:
      return null;
  }
}

/** Sorted, unique day numbers from 0 (Sunday) to 6 (Saturday). Anything else is dropped. */
export function normalizeDays(days) {
  const list = Array.isArray(days) ? days : [];
  const clean = [...new Set(list.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
  return clean.sort((a, b) => a - b);
}

/**
 * The choice a cron expression stands for, or null when the picker cannot show it. Used to open an existing schedule in
 * the picker. Anything the picker cannot make (a custom list, a range with a step) stays in the custom cron box.
 */
export function recurrenceFromCron(cron) {
  const parts = String(cron ?? "").trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [min, hour, dom, month, dow] = parts;

  const minuteStep = /^\*\/(\d+)$/.exec(min);
  if (minuteStep && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    const n = Number(minuteStep[1]);
    return MINUTE_STEPS.includes(n) ? { ...DEFAULT_RECURRENCE, repeat: "minutes", every: n } : null;
  }
  const hourStep = /^\*\/(\d+)$/.exec(hour);
  if (min === "0" && hourStep && dom === "*" && month === "*" && dow === "*") {
    const n = Number(hourStep[1]);
    return HOUR_STEPS.includes(n) ? { ...DEFAULT_RECURRENCE, repeat: "hourly", every: n } : null;
  }

  // Several hours in one day, such as "0 9,16 * * 2": the "On chosen hours" repeat.
  if (/^\d+$/.test(min) && /^\d{1,2}(,\d{1,2})+$/.test(hour) && dom === "*" && month === "*") {
    const minute = Number(min);
    const hours = normalizeHours(hour.split(",").map(Number));
    if (minute > 59 || hours.length !== hour.split(",").length || hours.some((h) => h > 23)) return null;
    if (dow === "*") return { ...DEFAULT_RECURRENCE, repeat: "chosenHours", minute, hours, days: [] };
    if (/^[0-6](,[0-6])*$/.test(dow)) {
      return { ...DEFAULT_RECURRENCE, repeat: "chosenHours", minute, hours, days: normalizeDays(dow.split(",").map(Number)) };
    }
    return null;
  }

  if (!/^\d+$/.test(min) || !/^\d+$/.test(hour)) return null;
  const minute = Number(min);
  const h = Number(hour);
  if (minute > 59 || h > 23) return null;
  const time = `${String(h).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const base = { ...DEFAULT_RECURRENCE, time };

  if (dom === "*" && month === "*") {
    if (dow === "*") return { ...base, repeat: "daily" };
    if (dow === "1-5") return { ...base, repeat: "weekdays" };
    if (dow === "0,6" || dow === "6,0") return { ...base, repeat: "weekends" };
    if (/^[0-6](,[0-6])*$/.test(dow)) {
      const days = normalizeDays(dow.split(",").map(Number));
      return { ...base, repeat: "weekly", days };
    }
    return null;
  }
  if (dow === "*" && /^\d+$/.test(dom) && month === "*") {
    const d = Number(dom);
    return d >= 1 && d <= 31 ? { ...base, repeat: "monthly", dom: d } : null;
  }
  if (dow === "*" && /^\d+$/.test(dom) && /^\d+$/.test(month)) {
    const d = Number(dom);
    const m = Number(month);
    return d >= 1 && d <= 31 && m >= 1 && m <= 12 ? { ...base, repeat: "yearly", dom: d, month: m } : null;
  }
  return null;
}

/** The time in twelve-hour words, for example "9:00 AM". Returns "" for a bad time. */
export function formatClock(time) {
  const t = parseTime(time);
  if (!t) return "";
  const suffix = t.hour < 12 ? "AM" : "PM";
  const h12 = t.hour % 12 === 0 ? 12 : t.hour % 12;
  return `${h12}:${String(t.minute).padStart(2, "0")} ${suffix}`;
}

/** The choice in plain words, shown under the picker so the owner can read what will happen. */
export function describeRecurrence(rec) {
  const cron = cronFromRecurrence(rec);
  if (!cron) return "Pick a time and at least one day to see the schedule.";
  const clock = formatClock(rec.time);
  const every = Number(rec.every);
  switch (rec.repeat) {
    case "minutes":
      return `Every ${every} minutes`;
    case "hourly":
      return every === 1 ? "Every hour, on the hour" : `Every ${every} hours, on the hour`;
    case "daily":
      return `Every day at ${clock}`;
    case "weekdays":
      return `Every weekday (Mon to Fri) at ${clock}`;
    case "weekends":
      return `Every Saturday and Sunday at ${clock}`;
    case "weekly": {
      const names = normalizeDays(rec.days).map((d) => DAY_NAMES[d]);
      return `Every ${joinNames(names)} at ${clock}`;
    }
    case "chosenHours": {
      const times = normalizeHours(rec.hours).map((h) => formatClock(`${h}:${String(Number(rec.minute)).padStart(2, "0")}`));
      const dayNames = normalizeDays(rec.days).map((d) => DAY_NAMES[d]);
      const when = dayNames.length ? `on ${joinNames(dayNames)}` : "every day";
      return `At ${joinNames(times)} ${when}`;
    }
    case "monthly":
      return `On day ${Number(rec.dom)} of every month at ${clock}`;
    case "yearly":
      return `Every ${MONTH_NAMES[Number(rec.month) - 1]} ${Number(rec.dom)} at ${clock}`;
    default:
      return cron;
  }
}

function joinNames(names) {
  if (names.length <= 1) return names.join("");
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
