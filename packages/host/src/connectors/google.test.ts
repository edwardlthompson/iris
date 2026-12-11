import { describe, expect, it } from "vitest";
import { calendarInsertEvent, calendarListEvents, gmailSearch } from "./google.js";

function fakeFetch(
  routes: Array<{ match: RegExp; body: unknown; status?: number }>,
  seen: Array<{ url: string; init: RequestInit | undefined }> = [],
): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, init });
    const route = routes.find((r) => r.match.test(url));
    if (!route) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(route.body), {
      status: route.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

describe("gmailSearch", () => {
  it("lists matching messages and reads their headers and snippet", async () => {
    const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
    const f = fakeFetch(
      [
        { match: /\/messages\?/, body: { messages: [{ id: "m1" }] } },
        {
          match: /\/messages\/m1/,
          body: {
            snippet: "Invoice attached",
            payload: {
              headers: [
                { name: "Subject", value: "Invoice" },
                { name: "From", value: "ana@example.com" },
                { name: "Date", value: "Mon, 7 Dec 2026 09:00:00 +0000" },
              ],
            },
          },
        },
      ],
      seen,
    );
    const hits = await gmailSearch("tok-123", "invoice from:ana", 5, f);
    expect(hits).toEqual([
      {
        subject: "Invoice",
        from: "ana@example.com",
        to: "",
        date: "Mon, 7 Dec 2026 09:00:00 +0000",
        snippet: "Invoice attached",
      },
    ]);
    expect(seen[0]!.url).toContain("q=invoice+from%3Aana");
    expect(seen[0]!.url).toContain("maxResults=5");
    const auth = (seen[0]!.init!.headers as Record<string, string>).Authorization;
    expect(auth).toBe("Bearer tok-123");
  });

  it("throws a short error that names the status, not the token", async () => {
    const f = fakeFetch([{ match: /gmail/, body: { error: "bad" }, status: 401 }]);
    const err = await gmailSearch("tok-secret", "x", 5, f).catch((e: unknown) => e);
    expect(String(err)).toMatch(/401/);
    expect(String(err)).not.toContain("tok-secret");
  });
});

describe("calendarListEvents", () => {
  it("asks Google for single events in the window and maps them", async () => {
    const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
    const f = fakeFetch(
      [
        {
          match: /calendars\/primary\/events/,
          body: {
            items: [
              {
                summary: "Standup",
                start: { dateTime: "2026-12-11T09:00:00-04:00" },
                end: { dateTime: "2026-12-11T09:15:00-04:00" },
                location: "Room 2",
              },
              { summary: "Birthday", start: { date: "2026-12-12" }, end: { date: "2026-12-13" } },
            ],
          },
        },
      ],
      seen,
    );
    const events = await calendarListEvents(
      "tok",
      "2026-12-10T00:00:00Z",
      "2026-12-17T00:00:00Z",
      f,
    );
    expect(events[0]).toMatchObject({ summary: "Standup", location: "Room 2" });
    expect(events[1]).toMatchObject({ summary: "Birthday", allDay: true, start: "2026-12-12" });
    expect(seen[0]!.url).toContain("singleEvents=true");
    expect(seen[0]!.url).toContain("orderBy=startTime");
  });
});

describe("calendarInsertEvent", () => {
  it("posts the event with its times and returns the link", async () => {
    const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
    const f = fakeFetch(
      [{ match: /calendars\/primary\/events/, body: { htmlLink: "https://cal.example/e/1" } }],
      seen,
    );
    const link = await calendarInsertEvent(
      "tok",
      {
        title: "Review",
        start: "2026-12-14T09:30:00",
        end: "2026-12-14T10:00:00",
        location: "Office",
      },
      f,
    );
    expect(link).toBe("https://cal.example/e/1");
    expect(seen[0]!.init!.method).toBe("POST");
    const body = JSON.parse(String(seen[0]!.init!.body)) as Record<string, unknown>;
    expect(body.summary).toBe("Review");
    expect(body.start).toEqual({ dateTime: "2026-12-14T09:30:00" });
  });

  it("refuses an end before the start", async () => {
    await expect(
      calendarInsertEvent(
        "tok",
        { title: "x", start: "2026-12-14T10:00:00", end: "2026-12-14T09:00:00" },
        fakeFetch([]),
      ),
    ).rejects.toThrow(/end/);
  });
});
