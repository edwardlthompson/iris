import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { botApprovalSheetHtml } from "../www/bot-approval-sheet.js";

describe("the sheet a bot's approval opens on the phone", () => {
  it("names the bot and the step it wants to take", () => {
    const html = botApprovalSheetHtml({
      id: "req-1",
      bot: "Analyst",
      summary: "Ask Expert: What is 2+2?",
    });
    expect(html).toContain("Analyst");
    expect(html).toContain("Ask Expert: What is 2+2?");
  });

  it("gives Allow and Deny buttons that carry the request id", () => {
    const html = botApprovalSheetHtml({ id: "req-1", bot: "Analyst", summary: "Ask Expert" });
    expect(html).toContain('data-approval="req-1" data-decision="Allow"');
    expect(html).toContain('data-approval="req-1" data-decision="Deny"');
  });

  it("uses the labels the host sends, and Allow and Deny when it sends none", () => {
    const sent = botApprovalSheetHtml({
      id: "req-1",
      bot: "Analyst",
      summary: "x",
      labels: ["Allow", "Deny", "timeout"],
    });
    expect(sent).toContain('data-decision="timeout"');
    const none = botApprovalSheetHtml({ id: "req-1", bot: "Analyst", summary: "x" });
    expect(none).toContain('data-decision="Allow"');
    expect(none).toContain('data-decision="Deny"');
  });

  it("escapes the step text, so a question cannot put markup on the sheet", () => {
    const html = botApprovalSheetHtml({
      id: "req-1",
      bot: "Analyst",
      summary: "<img src=x onerror=alert(1)>",
    });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("names who asked the bot to answer, when another bot did", () => {
    const html = botApprovalSheetHtml({
      id: "req-1",
      bot: "ADB Peer",
      askedBy: "ADB Asker",
      summary: "Answer a question",
    });
    expect(html).toContain("ADB Peer");
    expect(html).toContain("asked by ADB Asker");
  });

  it("shows the whole question when the summary cut it short, and not when it does not", () => {
    const question = `Compare ${"the two options carefully ".repeat(8)}and say which is safer.`;
    const cut = botApprovalSheetHtml({
      id: "req-1",
      bot: "Analyst",
      summary: `Ask Expert: ${question.slice(0, 140)}`,
      detail: question,
    });
    expect(cut).toContain("and say which is safer.");
    const short = botApprovalSheetHtml({
      id: "req-1",
      bot: "Analyst",
      summary: "Ask Expert: What is 2+2?",
      detail: "What is 2+2?",
    });
    expect(short).not.toContain('class="approvalDetail"');
  });

  it("says what Allow and Deny do, and when an unanswered step counts as Deny", () => {
    const html = botApprovalSheetHtml({
      id: "req-1",
      bot: "Analyst",
      summary: "Ask Expert: What is 2+2?",
      timeoutMin: 30,
    });
    expect(html).toContain("Allow runs this step");
    expect(html).toContain("Deny skips it");
    expect(html).toContain("No answer in 30 minutes counts as Deny");
  });

  it("uses no class the settings guide hides, so the step text stays on the sheet", () => {
    const html = botApprovalSheetHtml({ id: "req-1", bot: "Analyst", summary: "Ask Expert" });
    expect(html).not.toContain("setGuide");
    expect(html).toContain('class="approvalStep"');
  });

  it("no stylesheet rule hides the sheet's step classes", () => {
    const css = readFileSync(new URL("../www/css/remote-a.css", import.meta.url), "utf8");
    for (const cls of ["approvalWho", "approvalStep", "approvalDetail", "approvalNote"]) {
      expect(css).not.toMatch(new RegExp(`\\.${cls}[^{]*\\{[^}]*display:\\s*none`));
    }
  });
});
