/**
 * Gmail (search, read headers) and Google Calendar (list, add) over the Google REST APIs. Headless:
 * the owner signs in once in the Connectors setup and stores the access token in connectors.json.
 * Tokens are sent only in the Authorization header and never appear in an error.
 */
import type { IcsEvent } from "./ics.js";

export type FetchFn = typeof fetch;

export type GmailHit = {
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
};

export type NewCalendarEvent = {
  title: string;
  start: string;
  end: string;
  location?: string | undefined;
  notes?: string | undefined;
};

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
const CALENDAR = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

async function googleCall(
  action: string,
  url: string,
  token: string,
  fetchFn: FetchFn,
  init: { method?: string; body?: unknown } = {},
): Promise<Record<string, unknown>> {
  const res = await fetchFn(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  if (!res.ok) {
    // The status is enough for the owner. The body and the token are left out on purpose.
    throw new Error(`Google ${action} failed: HTTP ${res.status}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

function header(headers: unknown, name: string): string {
  if (!Array.isArray(headers)) return "";
  const hit = headers.find(
    (h): h is { name: string; value: string } =>
      typeof h === "object" && h !== null && (h as { name?: unknown }).name === name,
  );
  return hit?.value ?? "";
}

/** Gmail messages matching a Gmail search query, newest first, with headers and a snippet. */
export async function gmailSearch(
  token: string,
  query: string,
  limit: number,
  fetchFn: FetchFn = fetch,
): Promise<GmailHit[]> {
  const max = Math.max(1, Math.min(limit, 20));
  const list = await googleCall(
    "Gmail search",
    `${GMAIL}?${new URLSearchParams({ q: query, maxResults: String(max) })}`,
    token,
    fetchFn,
  );
  const ids = Array.isArray(list.messages)
    ? list.messages.map((m) => String((m as { id?: unknown }).id ?? "")).filter(Boolean)
    : [];
  const out: GmailHit[] = [];
  for (const id of ids) {
    const meta = new URLSearchParams();
    meta.set("format", "metadata");
    for (const h of ["Subject", "From", "To", "Date"]) meta.append("metadataHeaders", h);
    const msg = await googleCall(
      "Gmail read",
      `${GMAIL}/${encodeURIComponent(id)}?${meta}`,
      token,
      fetchFn,
    );
    const payload = (msg.payload ?? {}) as { headers?: unknown };
    out.push({
      subject: header(payload.headers, "Subject"),
      from: header(payload.headers, "From"),
      to: header(payload.headers, "To"),
      date: header(payload.headers, "Date"),
      snippet: String(msg.snippet ?? ""),
    });
  }
  return out;
}

/** Events on the primary calendar between two instants, as the owner's calendar shows them. */
export async function calendarListEvents(
  token: string,
  timeMin: string,
  timeMax: string,
  fetchFn: FetchFn = fetch,
): Promise<IcsEvent[]> {
  const q = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "50",
  });
  const data = await googleCall("Calendar list", `${CALENDAR}?${q}`, token, fetchFn);
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map((raw) => {
    const e = raw as {
      summary?: string;
      location?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    };
    const allDay = !e.start?.dateTime;
    const start = e.start?.dateTime ?? e.start?.date ?? "";
    return {
      summary: e.summary ?? "(no title)",
      start,
      end: e.end?.dateTime ?? e.end?.date ?? start,
      location: e.location ?? "",
      allDay,
    };
  });
}

/** Adds an event to the primary calendar. Returns the link Google gives it. */
export async function calendarInsertEvent(
  token: string,
  ev: NewCalendarEvent,
  fetchFn: FetchFn = fetch,
): Promise<string> {
  const s = Date.parse(ev.start);
  const e = Date.parse(ev.end);
  if (Number.isNaN(s) || Number.isNaN(e)) throw new Error("start and end must be date-times");
  if (e <= s) throw new Error("end must be after start");
  const data = await googleCall("Calendar insert", CALENDAR, token, fetchFn, {
    method: "POST",
    body: {
      summary: ev.title,
      start: { dateTime: ev.start },
      end: { dateTime: ev.end },
      ...(ev.location ? { location: ev.location } : {}),
      ...(ev.notes ? { description: ev.notes } : {}),
    },
  });
  return String(data.htmlLink ?? "");
}
