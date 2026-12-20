import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM browser module
import {
  dayLabel,
  daySeparatorHtml,
  durationLabel,
  relativeStamp,
  stampHtml,
} from "../www/run-time.js";

const now = new Date(2026, 11, 20, 13, 0, 0).getTime();

describe("bot run stamps (#115)", () => {
  it("labels days as Today, Yesterday, or a short date", () => {
    expect(dayLabel(now - 60_000, now)).toBe("Today");
    expect(dayLabel(new Date(2026, 11, 19, 20, 2).getTime(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 11, 14, 9, 0).getTime(), now)).toBe("Mon, Dec 14");
    expect(dayLabel(new Date(2025, 11, 14, 9, 0).getTime(), now)).toContain("2025");
  });

  it("writes recent runs relative to now", () => {
    expect(relativeStamp(now - 10_000, now)).toBe("just now");
    expect(relativeStamp(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(relativeStamp(new Date(2026, 11, 19, 20, 2).getTime(), now)).toBe("Yesterday 8:02 PM");
    expect(relativeStamp(new Date(2026, 11, 14, 8, 2).getTime(), now)).toBe("Dec 14, 8:02 AM");
  });

  it("formats durations and keeps the full date in the stamp title", () => {
    expect(durationLabel(850)).toBe("850 ms");
    expect(durationLabel(12_000)).toBe("12 s");
    expect(durationLabel(184_000)).toBe("3 min 4 s");
    expect(durationLabel(undefined)).toBe("");
    expect(stampHtml(now - 5 * 60_000, now)).toMatch(
      /<time class="runStamp" datetime="[^"]+" title="[^"]*2026[^"]*">5 min ago<\/time>/,
    );
    expect(daySeparatorHtml(now, now)).toContain(">Today<");
  });
});
