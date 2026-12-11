import { describe, expect, it } from "vitest";
import { eventsBetween, parseIcs } from "./ics.js";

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
