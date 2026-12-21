import { cronMatchesDate, type IrisSchedule } from "../bots-schedules.js";

export interface CalendarSlot {
  scheduleId: string;
  name: string;
  at: string;
  ts: number;
  priority: string;
}

export interface ScheduleCalendarReport {
  days: number;
  slots: CalendarSlot[];
  conflicts: Array<{ minute: string; count: number; names: string[] }>;
  hourlyLoad: number[];
}

/** Build a visual day/week schedule calendar, overlap detector, and 24-hour heatmap (C-025). */
export function buildScheduleCalendar(
  schedules: IrisSchedule[],
  now = new Date(),
  days = 7,
): ScheduleCalendarReport {
  const active = schedules.filter((s) => s.enabled);
  const start = Math.floor(now.getTime() / 60_000) * 60_000;
  const slots: CalendarSlot[] = [];
  const byMinute = new Map<string, string[]>();
  const hourlyLoad = Array.from({ length: 24 }, () => 0);
  // Step every 1 minute for exact cron matching (7 days = 10,080 iterations, fast in Node).
  const stepMs = 60_000;
  const maxDays = Math.min(31, Math.max(1, days));
  const endAligned = start + maxDays * 24 * 3600_000;
  for (let t = start; t < endAligned; t += stepMs) {
    const d = new Date(t);
    for (const s of active) {
      if (cronMatchesDate(s.cron, d, s.timezone)) {
        const iso = d.toISOString().slice(0, 16);
        slots.push({
          scheduleId: s.id,
          name: s.name,
          at: iso,
          ts: t,
          priority: s.priority ?? "normal",
        });
        hourlyLoad[d.getHours()] = (hourlyLoad[d.getHours()] ?? 0) + 1;
        const list = byMinute.get(iso) ?? [];
        list.push(s.name);
        byMinute.set(iso, list);
      }
    }
  }
  const conflicts = [...byMinute.entries()]
    .filter(([, names]) => names.length >= 2)
    .map(([minute, names]) => ({ minute, count: names.length, names }))
    .slice(0, 30);
  return { days, slots: slots.slice(0, 200), conflicts, hourlyLoad };
}
