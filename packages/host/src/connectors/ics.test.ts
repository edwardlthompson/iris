import { describe, expect, it } from "vitest";
import { eventsBetween, expandIcsEvents, parseIcs, syncNote } from "./ics.js";

const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "SUMMARY:Dentist",
  "DTSTART;TZID=America/Puerto_Rico:20261211T100000",
  "DTEND;TZID=America/Puerto_Rico:20261211T110000",
  "LOCATION:Main St\\, Suite 4",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:Long call with a very long title that is",
  "  folded onto a second line",
  "DTSTART:20261212T150000Z",
  "DTEND:20261212T160000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "SUMMARY:Holiday",
  "DTSTART;VALUE=DATE:20261225",
  "DTEND;VALUE=DATE:20261226",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseIcs", () => {
  it("reads each VEVENT with its summary, times and location", () => {
    const events = parseIcs(ICS);
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({
      summary: "Dentist",
      start: "2026-12-11T10:00:00",
      end: "2026-12-11T11:00:00",
      location: "Main St, Suite 4",
    });
  });

  it("unfolds continued lines and keeps UTC times as UTC", () => {
    const events = parseIcs(ICS);
    expect(events[1]!.summary).toBe(
      "Long call with a very long title that is folded onto a second line",
    );
    expect(events[1]!.start).toBe("2026-12-12T15:00:00Z");
  });

  it("marks all-day events by date only", () => {
    expect(parseIcs(ICS)[2]).toMatchObject({ start: "2026-12-25", allDay: true });
  });

  it("returns nothing for text that is not a calendar", () => {
    expect(parseIcs("hello")).toEqual([]);
  });
});

describe("eventsBetween", () => {
  it("keeps events that overlap the window, soonest first", () => {
    const events = parseIcs(ICS);
    const from = Date.parse("2026-12-11T00:00:00");
    const to = Date.parse("2026-12-12T23:59:59");
    const picked = eventsBetween(events, from, to);
    expect(picked.map((e) => e.summary)).toEqual([
      "Dentist",
      "Long call with a very long title that is folded onto a second line",
    ]);
  });
});

function startsOf(events: { start: string }[]): string[] {
  return events.map((e) => e.start);
}

describe("expandIcsEvents", () => {
  const from = (s: string) => Date.parse(s);

  it("leaves one-off events exactly as eventsBetween would", () => {
    const events = parseIcs(ICS);
    const a = Date.parse("2026-12-11T00:00:00");
    const b = Date.parse("2026-12-12T23:59:59");
    expect(eventsBetween(expandIcsEvents(events, a, b), a, b)).toEqual(eventsBetween(events, a, b));
  });

  it("repeats a weekly event on each listed weekday inside the window", () => {
    const events = parseIcs(
      [
        "BEGIN:VEVENT",
        "SUMMARY:Standup",
        "DTSTART:20261207T090000",
        "DTEND:20261207T093000",
        "RRULE:FREQ=WEEKLY;BYDAY=MO,WE",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const out = eventsBetween(
      expandIcsEvents(events, Date.parse("2026-12-07T00:00:00"), Date.parse("2026-12-16T00:00:00")),
      Date.parse("2026-12-07T00:00:00"),
      Date.parse("2026-12-16T00:00:00"),
    );
    expect(startsOf(out)).toEqual([
      "2026-12-07T09:00:00",
      "2026-12-09T09:00:00",
      "2026-12-14T09:00:00",
    ]);
    expect(out[0]!.end).toBe("2026-12-07T09:30:00");
  });

  it("stops a daily event after COUNT occurrences, counting from DTSTART", () => {
    const events = parseIcs(
      [
        "BEGIN:VEVENT",
        "SUMMARY:Pills",
        "DTSTART:20261201T100000",
        "DTEND:20261201T101000",
        "RRULE:FREQ=DAILY;COUNT=3",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const a = Date.parse("2026-12-01T00:00:00");
    const b = Date.parse("2026-12-31T00:00:00");
    expect(startsOf(eventsBetween(expandIcsEvents(events, a, b), a, b))).toEqual([
      "2026-12-01T10:00:00",
      "2026-12-02T10:00:00",
      "2026-12-03T10:00:00",
    ]);
  });

  it("stops at UNTIL", () => {
    const events = parseIcs(
      [
        "BEGIN:VEVENT",
        "SUMMARY:Run",
        "DTSTART:20261201T060000",
        "DTEND:20261201T070000",
        "RRULE:FREQ=DAILY;UNTIL=20261202T235959",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const a = Date.parse("2026-12-01T00:00:00");
    const b = Date.parse("2026-12-31T00:00:00");
    expect(startsOf(eventsBetween(expandIcsEvents(events, a, b), a, b))).toEqual([
      "2026-12-01T06:00:00",
      "2026-12-02T06:00:00",
    ]);
  });

  it("skips months with no 31st for a monthly event", () => {
    const events = parseIcs(
      [
        "BEGIN:VEVENT",
        "SUMMARY:Rent",
        "DTSTART:20260131T080000",
        "DTEND:20260131T081500",
        "RRULE:FREQ=MONTHLY",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const a = Date.parse("2026-02-01T00:00:00");
    const b = Date.parse("2026-05-01T00:00:00");
    expect(startsOf(eventsBetween(expandIcsEvents(events, a, b), a, b))).toEqual([
      "2026-03-31T08:00:00",
    ]);
  });

  it("repeats a yearly event on 29 February only in leap years", () => {
    const events = parseIcs(
      [
        "BEGIN:VEVENT",
        "SUMMARY:Leap day",
        "DTSTART;VALUE=DATE:20240229",
        "DTEND;VALUE=DATE:20240230",
        "RRULE:FREQ=YEARLY",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const a = Date.parse("2025-01-01T00:00:00");
    const b = Date.parse("2029-01-01T00:00:00");
    expect(startsOf(eventsBetween(expandIcsEvents(events, a, b), a, b))).toEqual(["2028-02-29"]);
  });

  it("keeps the Z suffix on UTC recurring events", () => {
    const events = parseIcs(
      [
        "BEGIN:VEVENT",
        "SUMMARY:Sync",
        "DTSTART:20261201T150000Z",
        "DTEND:20261201T160000Z",
        "RRULE:FREQ=DAILY;COUNT=2",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const a = from("2026-12-01T00:00:00Z");
    const b = from("2026-12-31T00:00:00Z");
    expect(startsOf(eventsBetween(expandIcsEvents(events, a, b), a, b))).toEqual([
      "2026-12-01T15:00:00Z",
      "2026-12-02T15:00:00Z",
    ]);
  });

  it("falls back to the first occurrence when the rule is not understood", () => {
    const events = parseIcs(
      [
        "BEGIN:VEVENT",
        "SUMMARY:Odd",
        "DTSTART:20261201T100000",
        "DTEND:20261201T110000",
        "RRULE:FREQ=HOURLY",
        "END:VEVENT",
      ].join("\r\n"),
    );
    const a = Date.parse("2026-12-01T00:00:00");
    const b = Date.parse("2026-12-31T00:00:00");
    expect(startsOf(eventsBetween(expandIcsEvents(events, a, b), a, b))).toEqual([
      "2026-12-01T10:00:00",
    ]);
  });
});

describe("syncNote", () => {
  const now = new Date("2026-12-12T12:00:00Z");

  it("says the sync time is unknown when there is no sidecar", () => {
    expect(syncNote(undefined, now)).toMatch(/sync time is unknown/);
  });

  it("says how long ago the last sync was when it is recent", () => {
    const json = JSON.stringify({ lastSyncedAt: "2026-12-12T11:30:00Z" });
    expect(syncNote(json, now)).toBe("Continuum last synced 30 min ago.");
  });

  it("warns when the last sync is more than two hours old", () => {
    const json = JSON.stringify({ lastSyncedAt: "2026-12-12T08:00:00Z" });
    expect(syncNote(json, now)).toMatch(/4 h ago, so events may be out of date/);
  });

  it("treats a broken sidecar as unknown", () => {
    expect(syncNote("{not json", now)).toMatch(/sync time is unknown/);
    expect(syncNote("null", now)).toMatch(/sync time is unknown/);
  });
});
