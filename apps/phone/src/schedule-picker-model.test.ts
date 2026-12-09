import { describe, expect, it } from "vitest";
import {
  cronFromRecurrence,
  describeRecurrence,
  formatClock,
  normalizeDays,
  parseTime,
  pickerFieldsFor,
  recurrenceFromCron,
  REPEAT_OPTIONS,
} from "../www/schedule-picker-model.js";
import {
  SCHEDULE_PRESETS,
  routineInputFromForm,
  scheduleSelectState,
} from "../www/bots-tab-form.js";

const rec = (over: Record<string, unknown>) => ({
  repeat: "daily",
  every: 1,
  time: "09:00",
  days: [1],
  dom: 1,
  month: 1,
  ...over,
});

/** Only the forms the host's cron matcher reads: `*`, `*\/n`, `a-b`, comma lists and single numbers. */
const HOST_CRON_FIELD = /^(\*|\*\/\d+|\d+(-\d+)?)(,(\*|\*\/\d+|\d+(-\d+)?))*$/;

describe("cronFromRecurrence", () => {
  it("builds a cron for each repeat", () => {
    expect(cronFromRecurrence(rec({ repeat: "minutes", every: 15 }))).toBe("*/15 * * * *");
    expect(cronFromRecurrence(rec({ repeat: "hourly", every: 2 }))).toBe("0 */2 * * *");
    expect(cronFromRecurrence(rec({ repeat: "daily", time: "07:30" }))).toBe("30 7 * * *");
    expect(cronFromRecurrence(rec({ repeat: "weekdays", time: "08:30" }))).toBe("30 8 * * 1-5");
    expect(cronFromRecurrence(rec({ repeat: "weekends", time: "09:00" }))).toBe("0 9 * * 0,6");
    expect(cronFromRecurrence(rec({ repeat: "weekly", days: [3, 1, 5], time: "17:00" }))).toBe(
      "0 17 * * 1,3,5",
    );
    expect(cronFromRecurrence(rec({ repeat: "monthly", dom: 15, time: "09:00" }))).toBe(
      "0 9 15 * *",
    );
    expect(cronFromRecurrence(rec({ repeat: "yearly", dom: 1, month: 1, time: "09:00" }))).toBe(
      "0 9 1 1 *",
    );
  });

  it("refuses an incomplete or unknown choice", () => {
    expect(cronFromRecurrence(rec({ repeat: "weekly", days: [] }))).toBeNull();
    expect(cronFromRecurrence(rec({ repeat: "daily", time: "25:00" }))).toBeNull();
    expect(cronFromRecurrence(rec({ repeat: "daily", time: "" }))).toBeNull();
    expect(cronFromRecurrence(rec({ repeat: "minutes", every: 7 }))).toBeNull();
    expect(cronFromRecurrence(rec({ repeat: "hourly", every: 5 }))).toBeNull();
    expect(cronFromRecurrence(rec({ repeat: "monthly", dom: 32 }))).toBeNull();
    expect(cronFromRecurrence(rec({ repeat: "nope" }))).toBeNull();
  });

  it("only emits cron forms the host matcher reads", () => {
    const choices = [
      rec({ repeat: "minutes", every: 30 }),
      rec({ repeat: "hourly", every: 12 }),
      rec({ repeat: "daily" }),
      rec({ repeat: "weekdays" }),
      rec({ repeat: "weekends" }),
      rec({ repeat: "weekly", days: [0, 2, 6] }),
      rec({ repeat: "monthly", dom: 31 }),
      rec({ repeat: "yearly", dom: 29, month: 2 }),
    ];
    for (const c of choices) {
      const cron = cronFromRecurrence(c) as string;
      expect(cron.split(" ")).toHaveLength(5);
      for (const field of cron.split(" ")) expect(field).toMatch(HOST_CRON_FIELD);
    }
  });
});

describe("recurrenceFromCron", () => {
  it("reads back every cron the picker can make", () => {
    const choices = [
      rec({ repeat: "minutes", every: 10 }),
      rec({ repeat: "hourly", every: 4 }),
      rec({ repeat: "daily", time: "06:05" }),
      rec({ repeat: "weekdays", time: "17:00" }),
      rec({ repeat: "weekends", time: "09:00" }),
      rec({ repeat: "weekly", days: [1, 4], time: "09:00" }),
      rec({ repeat: "monthly", dom: 3, time: "09:00" }),
      rec({ repeat: "yearly", dom: 25, month: 12, time: "09:00" }),
    ];
    for (const c of choices) {
      const cron = cronFromRecurrence(c) as string;
      const back = recurrenceFromCron(cron);
      expect(back && cronFromRecurrence(back)).toBe(cron);
    }
  });

  it("returns null for cron the picker cannot show", () => {
    expect(recurrenceFromCron("0 9 * * 1-3,5")).toBeNull();
    expect(recurrenceFromCron("0 9 * * MON")).toBeNull();
    expect(recurrenceFromCron("0 9 1-5 * *")).toBeNull();
    expect(recurrenceFromCron("*/7 * * * *")).toBeNull();
    expect(recurrenceFromCron("not a cron")).toBeNull();
  });

  it("maps the existing presets to the picker where it can show them", () => {
    expect(recurrenceFromCron("30 8 * * 1-5")).toMatchObject({ repeat: "weekdays", time: "08:30" });
    expect(recurrenceFromCron("0 9 * * 1")).toMatchObject({
      repeat: "weekly",
      days: [1],
      time: "09:00",
    });
  });
});

describe("scheduleSelectState", () => {
  it("selects a preset, then the picker, then custom", () => {
    expect(scheduleSelectState("0 7 * * *").selected).toBe("0 7 * * *");
    expect(scheduleSelectState("0 9 * * 1,3").selected).toBe("__picker__");
    expect(scheduleSelectState("0 9 * * 1-3,5").selected).toBe("__custom__");
    expect(scheduleSelectState("").selected).toBe("");
  });

  it("offers the expanded preset list, the picker and custom", () => {
    const { opts } = scheduleSelectState("");
    expect(SCHEDULE_PRESETS.length).toBeGreaterThanOrEqual(15);
    expect(opts).toContain('value="__picker__"');
    expect(opts).toContain('value="__custom__"');
  });
});

describe("routineInputFromForm with the picker", () => {
  const base = { botId: "bot-a", name: "Check", prompt: "Look", kind: "schedule" };

  it("takes the picker's cron when the picker is chosen", () => {
    const out = routineInputFromForm({ ...base, cron: "__picker__", pickedCron: "0 9 * * 1,3" });
    expect(out).toMatchObject({ routine: { trigger: { kind: "schedule", cron: "0 9 * * 1,3" } } });
  });

  it("asks for a schedule when the picker is incomplete", () => {
    const out = routineInputFromForm({ ...base, cron: "__picker__", pickedCron: "" });
    expect(out).toHaveProperty("error");
  });

  it("still takes a preset and a custom cron", () => {
    expect(routineInputFromForm({ ...base, cron: "0 6 * * *" })).toMatchObject({
      routine: { trigger: { cron: "0 6 * * *" } },
    });
    expect(
      routineInputFromForm({ ...base, cron: "__custom__", customCron: "5 4 * * *" }),
    ).toMatchObject({
      routine: { trigger: { cron: "5 4 * * *" } },
    });
  });
});

describe("picker fields and words", () => {
  it("shows only the fields each repeat needs", () => {
    expect(pickerFieldsFor("minutes")).toEqual({ everyMinutes: true });
    expect(pickerFieldsFor("weekly")).toEqual({ days: true, time: true });
    expect(pickerFieldsFor("yearly")).toEqual({ dom: true, month: true, time: true });
  });

  it("describes the choice in plain words", () => {
    expect(describeRecurrence(rec({ repeat: "weekly", days: [1, 3], time: "09:00" }))).toBe(
      "Every Monday and Wednesday at 9:00 AM",
    );
    expect(describeRecurrence(rec({ repeat: "weekly", days: [], time: "09:00" }))).toMatch(
      /Pick a time/,
    );
    expect(describeRecurrence(rec({ repeat: "daily", time: "18:05" }))).toBe(
      "Every day at 6:05 PM",
    );
    expect(describeRecurrence(rec({ repeat: "yearly", dom: 1, month: 1, time: "00:00" }))).toBe(
      "Every January 1 at 12:00 AM",
    );
  });

  it("parses times and formats them", () => {
    expect(parseTime("7:05")).toEqual({ hour: 7, minute: 5 });
    expect(parseTime("24:00")).toBeNull();
    expect(formatClock("12:30")).toBe("12:30 PM");
    expect(normalizeDays([6, 0, 6, 9, -1])).toEqual([0, 6]);
  });
});

describe("schedulePickerHtml", () => {
  it("starts from the schedule it is given and writes its cron into the hidden field", async () => {
    const { schedulePickerHtml } = await import("../www/schedule-picker.js");
    const html = schedulePickerHtml({
      id: "btPicker",
      cronId: "btPickedCron",
      rec: { repeat: "weekly", days: [1, 3], time: "09:30" },
    });
    expect(html).toContain('id="btPickedCron"');
    expect(html).toContain('value="30 9 * * 1,3"');
    expect(html).toContain('<option value="weekly" selected>');
    expect(html).toMatch(/data-sp="day" value="1" checked/);
    expect(html).toMatch(/data-sp="day" value="3" checked/);
    expect(html).not.toMatch(/data-sp="day" value="2" checked/);
    // Only the weekly fields are visible; the minute and hour blocks are hidden.
    expect(html).toMatch(/data-sp-block="days"(?! hidden)/);
    expect(html).toMatch(/data-sp-block="everyMinutes" hidden/);
  });

  it("starts hidden when the schedule is not the picker's", async () => {
    const { schedulePickerHtml } = await import("../www/schedule-picker.js");
    const html = schedulePickerHtml({
      id: "rtPicker",
      cronId: "rtPickedCron",
      cronName: "pickedCron",
      hidden: true,
    });
    expect(html).toContain('id="rtPicker" data-sp-root hidden');
    expect(html).toContain('name="pickedCron"');
  });
});

describe("On chosen hours", () => {
  it("builds a cron from the ticked hours, the minute and the optional days", () => {
    expect(
      cronFromRecurrence(rec({ repeat: "chosenHours", hours: [16, 9, 9], minute: 30, days: [] })),
    ).toBe("30 9,16 * * *");
    expect(
      cronFromRecurrence(rec({ repeat: "chosenHours", hours: [16], minute: 0, days: [2] })),
    ).toBe("0 16 * * 2");
    expect(
      cronFromRecurrence(rec({ repeat: "chosenHours", hours: [], minute: 0, days: [] })),
    ).toBeNull();
    expect(
      cronFromRecurrence(rec({ repeat: "chosenHours", hours: [24], minute: 0, days: [] })),
    ).toBeNull();
  });

  it("reads a multi-hour cron back into the picker", () => {
    expect(recurrenceFromCron("0 9,16 * * 2")).toMatchObject({
      repeat: "chosenHours",
      minute: 0,
      hours: [9, 16],
      days: [2],
    });
    expect(recurrenceFromCron("15 8,12,18 * * *")).toMatchObject({
      repeat: "chosenHours",
      minute: 15,
      hours: [8, 12, 18],
      days: [],
    });
  });

  it("keeps the single-hour forms in their old repeats", () => {
    expect(recurrenceFromCron("0 16 * * 2")).toMatchObject({ repeat: "weekly", days: [2] });
    expect(recurrenceFromCron("0 9 * * *")).toMatchObject({ repeat: "daily" });
  });

  it("describes the choice in plain words", () => {
    expect(
      describeRecurrence(rec({ repeat: "chosenHours", hours: [9, 16], minute: 0, days: [2] })),
    ).toBe("At 9:00 AM and 4:00 PM on Tuesday");
    expect(
      describeRecurrence(rec({ repeat: "chosenHours", hours: [8, 12, 18], minute: 15, days: [] })),
    ).toBe("At 8:15 AM, 12:15 PM and 6:15 PM every day");
  });

  it("is a plain repeat in the list, with its own fields", () => {
    expect(REPEAT_OPTIONS.some((o) => o.value === "chosenHours")).toBe(true);
    expect(pickerFieldsFor("chosenHours")).toEqual({ hours: true, minute: true, days: true });
  });
});
