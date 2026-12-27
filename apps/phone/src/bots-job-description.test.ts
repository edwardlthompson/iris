import { describe, expect, it } from "vitest";
import { botJobDescriptionHtml, readJobDescription, renderBotForm } from "../www/bots-tab-form.js";

describe("seven-column bot job-description remit step (S87-09)", () => {
  it("renders all seven remit columns inside bot creation form", () => {
    const html = renderBotForm(
      { isNew: true, bot: { name: "", systemPrompt: "" }, sched: null },
      [],
    );
    expect(html).toContain('id="btRemitStep"');
    for (const id of [
      "btRemitBrief",
      "btRemitApproval",
      "btRemitTrigger",
      "btRemitTz",
      "btRemitDoneWhen",
      "btRemitCheck",
    ]) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('data-bt-remit-kind="read"');
    expect(html).toContain('data-bt-remit-kind="ledger"');
  });

  it("reads populated remit values and skips empty forms", () => {
    const markup = botJobDescriptionHtml({
      brief: "Watch nightly CI",
      allowedToolKinds: ["read", "search"],
      approval: "ask",
      trigger: "0 7 * * *",
      tz: "America/New_York",
      doneWhen: "Posted summary",
      check: "ci_green",
    });
    expect(markup).toContain("Watch nightly CI");
    expect(markup).toContain("America/New_York");

    const fakeRoot = {
      querySelector: (sel: string) => {
        const map: Record<string, { value: string }> = {
          "#btRemitStep": { value: "" },
          "#btRemitBrief": { value: " Watch nightly CI " },
          "#btRemitApproval": { value: "ask" },
          "#btRemitTrigger": { value: "0 7 * * *" },
          "#btRemitTz": { value: "America/New_York" },
          "#btRemitDoneWhen": { value: "Summary posted" },
          "#btRemitCheck": { value: "ci_green" },
        };
        return map[sel] ?? null;
      },
      querySelectorAll: () => [{ getAttribute: () => "read" }, { getAttribute: () => "search" }],
    };
    expect(readJobDescription(fakeRoot)).toEqual({
      brief: "Watch nightly CI",
      allowedToolKinds: ["read", "search"],
      approval: "ask",
      trigger: "0 7 * * *",
      tz: "America/New_York",
      doneWhen: "Summary posted",
      check: "ci_green",
    });
    expect(
      readJobDescription({ querySelector: () => null, querySelectorAll: () => [] }),
    ).toBeUndefined();
  });
});
