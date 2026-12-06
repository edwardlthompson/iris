import { describe, expect, it } from "vitest";
import {
  routineFormHtml,
  routineInputFromForm,
  routineLastRunText,
  routinesPanelHtml,
  routineTriggerText,
} from "../www/bots-tab-form.js";

const bots = [{ id: "bot-a", name: "Ada" }];

describe("routineInputFromForm", () => {
  it("reads a schedule routine, and an unticked Turned on box means off", () => {
    expect(
      routineInputFromForm({
        botId: "bot-a",
        name: " Morning brief ",
        prompt: "Summarize the news",
        kind: "schedule",
        cron: "0 7 * * *",
      }),
    ).toEqual({
      routine: {
        botId: "bot-a",
        name: "Morning brief",
        prompt: "Summarize the news",
        trigger: { kind: "schedule", cron: "0 7 * * *" },
        enabled: false,
      },
    });
  });

  it("uses the typed cron when Custom is picked, and keeps the id and rule when editing", () => {
    expect(
      routineInputFromForm({
        id: "r1",
        botId: "bot-a",
        name: "Pulse",
        prompt: "Check",
        rule: " the PR is ready ",
        kind: "schedule",
        cron: "__custom__",
        customCron: " 0 */2 * * * ",
        enabled: "on",
      }),
    ).toEqual({
      routine: {
        id: "r1",
        botId: "bot-a",
        name: "Pulse",
        prompt: "Check",
        rule: "the PR is ready",
        trigger: { kind: "schedule", cron: "0 */2 * * *" },
        enabled: true,
      },
    });
  });

  it("needs a page address that starts with http or https for a watch", () => {
    const base = { botId: "bot-a", name: "Watch", prompt: "Look", kind: "watch", enabled: "on" };
    expect(routineInputFromForm({ ...base, url: "example.com/page" }).error).toMatch(/http/);
    expect(routineInputFromForm({ ...base, url: "https://example.com/page" })).toEqual({
      routine: {
        botId: "bot-a",
        name: "Watch",
        prompt: "Look",
        trigger: { kind: "watch", url: "https://example.com/page" },
        enabled: true,
      },
    });
  });

  it("reads a GitHub filter, defaults to any, and refuses an unknown one", () => {
    const base = { botId: "bot-a", name: "Repo", prompt: "Look", kind: "github" };
    expect(routineInputFromForm(base).routine?.trigger).toEqual({ kind: "github", filter: "any" });
    expect(routineInputFromForm({ ...base, filter: "pr" }).routine?.trigger).toEqual({
      kind: "github",
      filter: "pr",
    });
    expect(routineInputFromForm({ ...base, filter: "merge" }).error).toMatch(/filter/);
  });

  it("names what is missing", () => {
    const full = { botId: "bot-a", name: "n", prompt: "p", kind: "schedule", cron: "0 7 * * *" };
    expect(routineInputFromForm({ ...full, botId: "" }).error).toMatch(/bot/);
    expect(routineInputFromForm({ ...full, name: "  " }).error).toMatch(/name/);
    expect(routineInputFromForm({ ...full, prompt: "" }).error).toMatch(/Tell the bot/);
    expect(routineInputFromForm({ ...full, kind: "" }).error).toMatch(/starts this routine/);
    expect(routineInputFromForm({ ...full, cron: "" }).error).toMatch(/schedule/);
  });
});

describe("routine text", () => {
  it("says a routine's trigger and last run in words", () => {
    expect(routineTriggerText({ trigger: { kind: "schedule", cron: "0 7 * * *" } })).toContain(
      "Daily at 7:00 AM",
    );
    expect(routineTriggerText({ trigger: { kind: "github", filter: "pr" } })).toBe(
      "GitHub: Pull requests",
    );
    expect(
      routineTriggerText({ trigger: { kind: "watch", url: "https://example.com/a" } }),
    ).toContain("https://example.com/a");
    expect(routineLastRunText({ runs: [] })).toBe("Not run yet");
    expect(
      routineLastRunText({
        runs: [{ at: 1_700_000_000_000, trigger: "manual", outcome: "judged_no", detail: "" }],
      }),
    ).toContain("its rule said no");
  });
});

describe("routinesPanelHtml", () => {
  it("lists each routine with its buttons, and escapes its name, link and rule", () => {
    const html = routinesPanelHtml({
      bots,
      routines: [
        {
          id: "r1",
          botId: "bot-a",
          name: "<img src=x onerror=alert(1)>",
          trigger: { kind: "watch", url: "https://example.com/?a=<b>" },
          prompt: "Look",
          rule: "ready <now>",
          enabled: true,
          runs: [],
        },
      ],
    });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("Only when: ready &lt;now&gt;");
    expect(html).toContain('data-bt="routineRun" data-id="r1"');
    expect(html).toContain('data-bt="routineEdit" data-id="r1"');
    expect(html).toContain('data-bt="routineDel" data-id="r1"');
    expect(html).toContain("Ada");
    expect(html).toContain('id="routineForm"');
  });

  it("shows a note when there are no routines, and no form when there are no bots", () => {
    const empty = routinesPanelHtml({ bots, routines: [] });
    expect(empty).toContain("No routines yet");
    expect(empty).toContain('id="routineForm"');
    const noBots = routinesPanelHtml({ bots: [], routines: [] });
    expect(noBots).toContain("Make a bot first");
    expect(noBots).not.toContain('id="routineForm"');
  });

  it("says it is loading until the host's list arrives, rather than that there are no routines", () => {
    const html = routinesPanelHtml({ bots, routines: [], loading: true });
    expect(html).toContain("Loading routines");
    expect(html).not.toContain("No routines yet");
  });

  it("starts a new routine on a schedule, with no Cancel edit button", () => {
    const html = routineFormHtml(null, bots);
    expect(html).toContain('<div data-rt-kind="schedule">');
    expect(html).toContain('<div data-rt-kind="watch" hidden>');
    expect(html).toContain("Add routine");
    expect(html).not.toContain('data-bt="routineNew"');
  });

  it("pre-fills the form for the routine being edited, shows a paused routine as off, and offers Cancel edit", () => {
    const html = routineFormHtml(
      {
        id: "r1",
        botId: "bot-a",
        name: "Issues",
        prompt: "Triage",
        trigger: { kind: "github", filter: "issue" },
        enabled: false,
        runs: [],
      },
      bots,
    );
    expect(html).toContain('value="r1"');
    expect(html).toContain('value="Issues"');
    expect(html).toContain('value="issue" selected');
    expect(html).toContain('<div data-rt-kind="watch" hidden>');
    expect(html).toContain('name="enabled">');
    expect(html).toContain('data-bt="routineNew"');
    expect(html).toContain("Save routine");
  });
});
