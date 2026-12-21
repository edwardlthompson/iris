import { isSafePublicUrl } from "../pool-web.js";

/**
 * Reads calendar events from an iCalendar (.ics) file, the format Continuum Calendar and most
 * calendar apps can export. Read-only. Recurring events (RRULE) are expanded inside a time window by
 * expandIcsEvents for DAILY, WEEKLY (with BYDAY), MONTHLY and YEARLY rules with INTERVAL, COUNT and
 * UNTIL. Other rules, and EXDATE and RECURRENCE-ID overrides, are not read. Pure functions, no I/O.
 */

export type IcsEvent = {
  summary: string;
  /** "2026-12-11T10:00:00" (local or with a TZID), "2026-12-12T15:00:00Z" (UTC) or "2026-12-25" (all day). */
  start: string;
  end: string;
  location: string;
  allDay: boolean;
  tz?: string;
  /** The raw RRULE value, such as "FREQ=WEEKLY;BYDAY=MO". Absent for one-off events. */
  rrule?: string;
};

function unescapeText(value: string): string {
  return value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}

/** Turns an iCalendar date or date-time value into the IcsEvent form. */
function readDate(value: string, params: string): { text: string; allDay: boolean; tz?: string } {
  const v = value.trim();
  if (/^\d{8}$/.test(v)) {
    return { text: `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`, allDay: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!m) return { text: v, allDay: false };
  const [, y, mo, d, h, mi, s, z] = m;
  const text = `${y}-${mo}-${d}T${h}:${mi}:${s}${z}`;
  const tz = /TZID=([^;:]+)/i.exec(params)?.[1];
  return tz ? { text, allDay: false, tz } : { text, allDay: false };
}

/** Reads every VEVENT in an .ics text. Text that is not a calendar gives no events. */
export function parseIcs(text: string): IcsEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const events: IcsEvent[] = [];
  let current: Record<string, { value: string; params: string }> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) events.push(toEvent(current));
      current = null;
      continue;
    }
    if (!current) continue;
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const head = line.slice(0, idx);
    const semi = head.indexOf(";");
    const name = (semi === -1 ? head : head.slice(0, semi)).toUpperCase();
    if (!(name in current)) {
      current[name] = {
        value: line.slice(idx + 1),
        params: semi === -1 ? "" : head.slice(semi + 1),
      };
    }
  }
  return events;
}

function toEvent(props: Record<string, { value: string; params: string }>): IcsEvent {
  const start = props.DTSTART ? readDate(props.DTSTART.value, props.DTSTART.params) : null;
  const end = props.DTEND ? readDate(props.DTEND.value, props.DTEND.params) : start;
  const first = start ?? { text: "", allDay: false, tz: undefined };
  return {
    summary: unescapeText(props.SUMMARY?.value ?? "(no title)"),
    start: first.text,
    end: end?.text ?? first.text,
    location: unescapeText(props.LOCATION?.value ?? ""),
    allDay: first.allDay,
    ...(first.tz ? { tz: first.tz } : {}),
    ...(props.RRULE?.value.trim() ? { rrule: props.RRULE.value.trim() } : {}),
  };
}

/** Milliseconds for an IcsEvent start or end. Floating and TZID times count as local time. */
export function eventMs(text: string, allDay: boolean): number {
  if (allDay) {
    const [y, m, d] = text.split("-").map(Number);
    return new Date(y!, m! - 1, d!).getTime();
  }
  return Date.parse(text);
}

/** Fetches a live ICS feed (`https://`, `webcal://`, or local `.ics` file) and returns upcoming events within `windowMinutes`. */
export async function fetchLiveIcsEvents(
  source: string,
  windowMinutes = 60,
  nowMs = Date.now(),
  fetchFn: typeof fetch = fetch,
): Promise<IcsEvent[]> {
  const src = source.trim();
  if (!src) return [];
  let text = "";
  if (/^(?:https?|webcal):\/\//i.test(src)) {
    const url = src.replace(/^webcal:\/\//i, "https://");
    if (!isSafePublicUrl(url)) {
      throw new Error("ICS feed URL must be a public http(s) address.");
    }
    const res = await fetchFn(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`ICS feed HTTP ${res.status}`);
    text = await res.text();
  } else {
    const { existsSync, readFileSync } = await import("node:fs");
    if (!existsSync(src)) return [];
    text = readFileSync(src, "utf8");
  }
  const all = parseIcs(text);
  const horizon = nowMs + Math.max(1, windowMinutes) * 60_000;
  return all.filter((ev) => {
    const t = eventMs(ev.start, ev.allDay);
    return Number.isFinite(t) && t >= nowMs - 60_000 && t <= horizon;
  });
}

/** Events that overlap [from, to], soonest first. */
export function eventsBetween(events: readonly IcsEvent[], from: number, to: number): IcsEvent[] {
  return events
    .filter((e) => {
      const s = eventMs(e.start, e.allDay);
      const en = eventMs(e.end, e.allDay);
      return !Number.isNaN(s) && s < to && en >= from;
    })
    .sort((a, b) => eventMs(a.start, a.allDay) - eventMs(b.start, b.allDay));
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Occurrence periods (days, weeks, months or years) read before giving up on a rule. */
const MAX_PERIODS = 20000;
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
type Rule = {
  freq: Freq;
  interval: number;
  count?: number;
  until?: number;
  /** Weekday codes 0 (Sunday) to 6, ordered Monday first. Empty when BYDAY is absent. */
  byDay: number[];
};

type Parts = { y: number; mo: number; d: number; time: string; allDay: boolean };

/** Splits an IcsEvent date text ("2026-12-11T10:00:00Z" or "2026-12-25") into its parts. */
function splitText(text: string): (Parts & { z: string }) | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}:\d{2})(Z?))?$/.exec(text);
  if (!m) return null;
  return {
    y: Number(m[1]),
    mo: Number(m[2]),
    d: Number(m[3]),
    time: m[4] ?? "",
    allDay: !m[4],
    z: m[5] ?? "",
  };
}

/** Days since 1970-01-01 for a calendar date. Pure calendar arithmetic, no time zone. */
function dayNumber(y: number, mo: number, d: number): number {
  return Date.UTC(y, mo - 1, d) / DAY_MS;
}

function dayFields(day: number): { y: number; mo: number; d: number } {
  const dt = new Date(day * DAY_MS);
  return { y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

function formatDay(day: number, parts: Parts & { z?: string }): string {
  const { y, mo, d } = dayFields(day);
  const date = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return parts.allDay ? date : `${date}T${parts.time}${parts.z ?? ""}`;
}

/** Reads an RRULE value. Returns null when the frequency is not one this reader expands. */
export function parseRrule(text: string): Rule | null {
  const fields = new Map<string, string>();
  for (const piece of text.split(";")) {
    const eq = piece.indexOf("=");
    if (eq > 0) fields.set(piece.slice(0, eq).trim().toUpperCase(), piece.slice(eq + 1).trim());
  }
  const freq = fields.get("FREQ")?.toUpperCase();
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return null;
  const interval = Math.max(1, Math.floor(Number(fields.get("INTERVAL") ?? "1")) || 1);
  const countRaw = fields.get("COUNT");
  const count = countRaw !== undefined ? Math.floor(Number(countRaw)) : undefined;
  const byDay = (fields.get("BYDAY") ?? "")
    .split(",")
    .map((s) => DAY_CODES.indexOf(s.trim().slice(-2).toUpperCase()))
    .filter((i) => i >= 0)
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const untilRaw = fields.get("UNTIL");
  let until: number | undefined;
  if (untilRaw) {
    const u = readDate(untilRaw, "");
    // A date-only UNTIL includes that whole day.
    until = u.allDay ? Date.parse(`${u.text}T23:59:59`) : Date.parse(u.text);
    if (Number.isNaN(until)) return null;
  }
  return {
    freq,
    interval,
    ...(count !== undefined && Number.isFinite(count) && count >= 1 ? { count } : {}),
    ...(until !== undefined ? { until } : {}),
    byDay,
  };
}

/** Day numbers of the occurrences in one period (day, week, month or year) of a rule. */
function periodDays(start: Parts, rule: Rule, period: number): number[] {
  const startDay = dayNumber(start.y, start.mo, start.d);
  const step = period * rule.interval;
  switch (rule.freq) {
    case "DAILY":
      return [startDay + step];
    case "WEEKLY": {
      const weekday = new Date(startDay * DAY_MS).getUTCDay();
      const weekStart = startDay - ((weekday + 6) % 7) + step * 7;
      if (rule.byDay.length === 0) return [startDay + step * 7];
      return rule.byDay
        .map((code) => weekStart + ((code + 6) % 7))
        .filter((day) => day >= startDay);
    }
    case "MONTHLY":
    case "YEARLY": {
      const monthsAhead = rule.freq === "MONTHLY" ? step : step * 12;
      const total = start.y * 12 + (start.mo - 1) + monthsAhead;
      const y = Math.floor(total / 12);
      const mo = (total % 12) + 1;
      // A month with no such day (the 31st in April) has no occurrence.
      const day = dayNumber(y, mo, start.d);
      return dayFields(day).mo === mo ? [day] : [];
    }
  }
}

/**
 * Turns each recurring event into its occurrences that start inside the window. One-off events and
 * rules this reader does not expand pass through unchanged, so an unknown rule still shows its
 * first occurrence, as before. Call eventsBetween on the result to keep only events in the window.
 */
export function expandIcsEvents(events: readonly IcsEvent[], from: number, to: number): IcsEvent[] {
  const out: IcsEvent[] = [];
  for (const e of events) {
    const rule = e.rrule ? parseRrule(e.rrule) : null;
    const start = splitText(e.start);
    const end = splitText(e.end) ?? start;
    if (!rule || !start || !end) {
      out.push(e);
      continue;
    }
    out.push(...occurrencesInWindow(e, rule, start, end, from, to));
  }
  return out;
}

function occurrencesInWindow(
  e: IcsEvent,
  rule: Rule,
  start: Parts & { z: string },
  end: Parts & { z: string },
  from: number,
  to: number,
): IcsEvent[] {
  const out: IcsEvent[] = [];
  const spanDays = dayNumber(end.y, end.mo, end.d) - dayNumber(start.y, start.mo, start.d);
  let seen = 0;
  for (let period = 0; period < MAX_PERIODS; period++) {
    for (const day of periodDays(start, rule, period)) {
      seen++;
      if (rule.count !== undefined && seen > rule.count) return out;
      const startText = formatDay(day, start);
      const startMs = eventMs(startText, start.allDay);
      if (rule.until !== undefined && startMs > rule.until) return out;
      // Occurrences are in date order, so the first one past the window ends the search.
      if (startMs >= to) return out;
      const endText = formatDay(day + spanDays, end);
      if (eventMs(endText, end.allDay) >= from) {
        out.push({ ...e, start: startText, end: endText });
      }
    }
  }
  return out;
}

/** Age of the last Continuum sync after which the bots say the events may be out of date. */
export const CONTINUUM_STALE_MS = 2 * 60 * 60 * 1000;

/**
 * The line the bots see about how fresh the Continuum events are. The sidecar is the JSON file
 * Continuum writes next to its .ics export, with a lastSyncedAt time in ISO form.
 */
export function syncNote(metaJson: string | undefined, now: Date): string {
  const unknown = "The Continuum last sync time is unknown, so events may be out of date.";
  if (!metaJson) return unknown;
  let at: number;
  try {
    const raw = JSON.parse(metaJson) as { lastSyncedAt?: unknown };
    at = Date.parse(String(raw.lastSyncedAt));
  } catch {
    return unknown;
  }
  if (Number.isNaN(at)) return unknown;
  const ageMs = Math.max(0, now.getTime() - at);
  if (ageMs > CONTINUUM_STALE_MS) {
    return `Continuum last synced ${Math.round(ageMs / 3600000)} h ago, so events may be out of date.`;
  }
  return `Continuum last synced ${Math.round(ageMs / 60000)} min ago.`;
}
