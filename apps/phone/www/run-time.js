/** Readable run stamps for bot threads: relative when recent, a day separator between days, full date on hover. */
const DAY = 86_400_000;

function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function clock(ms) {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** "Today", "Yesterday", "Mon, Dec 14", or "Mon, Dec 14, 2025" in another year. */
export function dayLabel(ts, now = Date.now()) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  const days = Math.round((startOfDay(now) - startOfDay(n)) / DAY);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  const sameYear = new Date(n).getFullYear() === new Date(now).getFullYear();
  return new Date(n).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** "just now", "5 min ago", "3 h ago" today; "Yesterday 8:02 PM"; else "Dec 14, 8:02 PM". */
export function relativeStamp(ts, now = Date.now()) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  const diff = now - n;
  const day = dayLabel(n, now);
  if (day === "Today" && diff >= 0) {
    if (diff < 60_000) return "just now";
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
    return `${Math.floor(diff / 3_600_000)} h ago · ${clock(n)}`;
  }
  if (day === "Yesterday") return `Yesterday ${clock(n)}`;
  const sameYear = new Date(n).getFullYear() === new Date(now).getFullYear();
  const date = new Date(n).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  return `${date}, ${clock(n)}`;
}

/** "850 ms", "12 s", "3 min 4 s". Empty when unknown. */
export function durationLabel(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1000) return `${Math.round(n)} ms`;
  const s = Math.round(n / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** A `<time>` element: relative text, full local date and time in the title for tap or hover. */
export function stampHtml(ts, now = Date.now()) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  const full = new Date(n).toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" });
  return `<time class="runStamp" datetime="${new Date(n).toISOString()}" title="${full}">${relativeStamp(n, now)}</time>`;
}

/** Day separator HTML for a bot thread. */
export function daySeparatorHtml(ts, now = Date.now()) {
  const label = dayLabel(ts, now);
  return label ? `<div class="runDaySep" role="separator"><span>${label}</span></div>` : "";
}
