/**
 * Reads calendar events from an iCalendar (.ics) file, the format Continuum Calendar and most
 * calendar apps can export. Read-only. Recurring events (RRULE) are read as their first occurrence
 * only. Pure functions, no I/O.
 */

export type IcsEvent = {
  summary: string;
  /** "2026-12-11T10:00:00" (local or with a TZID), "2026-12-12T15:00:00Z" (UTC) or "2026-12-25" (all day). */
  start: string;
  end: string;
  location: string;
  allDay: boolean;
  tz?: string;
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
