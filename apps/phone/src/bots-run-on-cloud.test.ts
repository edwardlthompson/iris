import { describe, expect, it } from "vitest";
import { botSaveBundle, renderBotForm } from "../www/bots-tab-form.js";

describe("bot form: Run on cloud (a scheduled run)", () => {
  it("is off for a new bot's schedule", () => {
    const html = renderBotForm(
      { bot: { name: "Brief", systemPrompt: "x", mode: "chat" }, sched: null, isNew: true },
      [],
    );
    expect(html).toContain('id="btRunOnCloud"');
    expect(html).not.toContain('id="btRunOnCloud" checked');
  });

  it("is checked when the saved schedule runs on cloud", () => {
    const html = renderBotForm(
      {
        bot: { id: "b1", name: "Brief", systemPrompt: "x", mode: "chat" },
        sched: { id: "s1", name: "Brief", cron: "0 9 * * *", prompt: "Brief me", runOnCloud: true },
        isNew: false,
      },
      [],
    );
    expect(html).toContain('id="btRunOnCloud" checked');
  });

  it("is unchecked for a schedule saved before the setting existed", () => {
    const html = renderBotForm(
      {
        bot: { id: "b2", name: "Brief", systemPrompt: "x", mode: "chat" },
        sched: { id: "s2", name: "Brief", cron: "0 9 * * *", prompt: "Brief me" },
        isNew: false,
      },
      [],
    );
    expect(html).toContain('id="btRunOnCloud"');
    expect(html).not.toContain('id="btRunOnCloud" checked');
  });
});

describe("bot save: Run on cloud rides with the schedule", () => {
  it("sends the setting on the schedule when it is on", () => {
    const bundle = botSaveBundle({
      id: "b1",
      form: { name: "Brief" },
      sched: null,
      cron: "0 9 * * *",
      taskPrompt: "Brief me",
      notifyOn: "always",
      runOnCloud: true,
    });
    expect(bundle.schedule.runOnCloud).toBe(true);
  });

  it("sends it off when the box is not ticked", () => {
    const bundle = botSaveBundle({
      id: undefined,
      form: { name: "Brief" },
      sched: null,
      cron: "0 9 * * *",
      taskPrompt: "Brief me",
      notifyOn: "always",
    });
    expect(bundle.schedule.runOnCloud).toBe(false);
  });

  it("sends no schedule for a manual bot, whatever the box says", () => {
    const bundle = botSaveBundle({
      id: undefined,
      form: { name: "Brief" },
      sched: null,
      cron: "",
      taskPrompt: "",
      notifyOn: "always",
      runOnCloud: true,
    });
    expect(bundle.schedule).toBeNull();
  });
});
