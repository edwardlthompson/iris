// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  bugbotFixMsg,
  bugbotHtml,
  consentGiveMsg,
  consentRevokeMsg,
  consentStatusHtml,
  consentStatusMsg,
  deployWatchAddMsg,
  deployWatchHtml,
  projectChecksShellHtml,
  securityHtml,
  securityPostMsg,
  specApproveMsg,
  specCreateMsg,
  specDetailHtml,
  specEditMsg,
  specListHtml,
} from "../www/project-checks-sheet.js";

function dom(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
}

describe("project checks sheet (FU-02, FU-06 consent)", () => {
  it("frames every section and its close button, with one element per section", () => {
    const root = dom(projectChecksShellHtml());
    for (const id of [
      "pcSpecs",
      "pcSpec",
      "pcNewSpec",
      "pcReview",
      "pcSecurity",
      "pcDeploy",
      "pcDeployAdd",
      "pcConsent",
      "pcConsentStatus",
    ]) {
      expect(root.querySelector(`#${id}`)).not.toBeNull();
    }
    expect(root.querySelector("[data-close]")).not.toBeNull();
  });

  it("lists specs with escaped slugs, and says so when there are none", () => {
    expect(specListHtml([])).toContain("No specs yet");
    const root = dom(specListHtml(['a"><img src=x>']));
    expect(root.querySelector("img")).toBeNull();
    expect(root.querySelector('[data-pc="spec-open"]')?.getAttribute("data-slug")).toBe(
      'a"><img src=x>',
    );
  });

  it("shows approvals, offers the next stage only when one is left, and keeps spec text inside its textarea", () => {
    const spec = {
      slug: "checkout",
      title: "Checkout",
      requirements: "Users pay.</textarea><script>bad()</script>",
      design: "Card only",
      tasks: [{ title: "t", scope: "s", acceptance: [] }],
      approved: { requirements: 1 },
    };
    const root = dom(specDetailHtml(spec, "design"));
    expect(root.querySelector("script")).toBeNull();
    expect(root.querySelector('[data-pc-field="requirements"]')?.textContent).toContain(
      "Users pay.</textarea>",
    );
    expect(root.querySelector('[data-pc="spec-approve"]')?.getAttribute("data-stage")).toBe(
      "design",
    );
    expect(specDetailHtml({ ...spec, approved: {} }, null)).toContain("Every stage is approved.");
    expect(specDetailHtml(null, null)).toContain("was not found");
  });

  it("carries each finding in its Fix button, so the fix sends the finding the owner saw", () => {
    const finding = {
      file: "src/a.ts",
      line: 7,
      severity: "high",
      category: "bug",
      summary: 'Uses "quotes" & <tags>',
      suggestedFix: "Escape it",
    };
    const root = dom(bugbotHtml({ ok: true, findings: [finding], text: "" }));
    const raw = root.querySelector('[data-pc="fix"]')?.getAttribute("data-finding") ?? "";
    expect(JSON.parse(raw)).toEqual(finding);
    expect(root.querySelector("span")?.textContent).toContain("src/a.ts:7");
  });

  it("shows the host's reason for a review that did not run, or the note when nothing was found", () => {
    expect(bugbotHtml({ ok: false, error: "No diff." })).toContain("No diff.");
    expect(bugbotHtml({ ok: true, findings: [], text: "No diff to review." })).toContain(
      "No diff to review.",
    );
  });

  it("offers the post only when the scan found something", () => {
    expect(securityHtml({ ok: true, total: 0, text: "" })).not.toContain('data-pc="post"');
    expect(securityHtml({ ok: true, total: 2, text: "two" })).toContain('data-pc="post"');
    expect(securityHtml({ ok: true, total: 2, text: "two" })).toContain("2 findings");
    expect(securityHtml({ ok: false, error: "audit failed" })).toContain("audit failed");
  });

  it("lists watches with escaped URLs and says so when there are none", () => {
    expect(deployWatchHtml([])).toContain("No deploy watches yet");
    const root = dom(
      deployWatchHtml([{ status: "ok", url: "https://x.example/<i>", lastResult: "200" }]),
    );
    expect(root.querySelector("i")).toBeNull();
    expect(root.textContent).toContain("https://x.example/<i>");
  });

  it("reads the consent status, with the audio rule for each case", () => {
    expect(
      consentStatusHtml({ ok: true, consent: null, allowed: { ok: false, reason: "none" } }),
    ).toContain("No consent on file");
    expect(
      consentStatusHtml({ ok: true, consent: { title: "Standup", keepAudio: false } }),
    ).toContain("deleted after transcription");
    expect(
      consentStatusHtml({ ok: true, consent: { title: "Standup", keepAudio: true } }),
    ).toContain("the raw audio is kept");
    expect(consentStatusHtml({ ok: false, error: "File broken." })).toContain("File broken.");
  });

  it("builds the spec, review and scan messages the host reads", () => {
    expect(specCreateMsg("  checkout  ", " Checkout ")).toEqual({
      type: "spec_create",
      slug: "checkout",
      title: "Checkout",
    });
    expect(specEditMsg("checkout", "R", "D")).toEqual({
      type: "spec_edit",
      slug: "checkout",
      requirements: "R",
      design: "D",
    });
    expect(specApproveMsg("checkout", "design")).toEqual({
      type: "spec_approve",
      slug: "checkout",
      stage: "design",
    });
    expect(bugbotFixMsg({ file: "a", line: 1 })).toEqual({
      type: "bugbot_fix",
      finding: { file: "a", line: 1 },
    });
    expect(securityPostMsg()).toEqual({ type: "security_scan_post", confirm: true });
  });

  it("adds a repo to a deploy watch only when one is typed", () => {
    expect(deployWatchAddMsg(" https://x.example ", "  ")).toEqual({
      type: "deploy_watch_add",
      url: "https://x.example",
    });
    expect(deployWatchAddMsg("https://x.example", "owner/app")).toEqual({
      type: "deploy_watch_add",
      url: "https://x.example",
      repo: "owner/app",
    });
  });

  it("gives consent only with local scope, the owner's time, and strict booleans", () => {
    const msg = consentGiveMsg(
      { meetingId: " m1 ", title: " Standup ", everyoneNotified: "yes", keepAudio: 1 },
      1234,
    );
    expect(msg).toEqual({
      type: "meeting_consent_give",
      consent: {
        meetingId: "m1",
        title: "Standup",
        acknowledgedAt: 1234,
        everyoneNotified: false,
        keepAudio: false,
        scope: "local",
      },
    });
    expect(consentGiveMsg({ everyoneNotified: true }, 1).consent).toMatchObject({
      everyoneNotified: true,
    });
    expect(consentStatusMsg("m1")).toEqual({ type: "meeting_consent_status", meetingId: "m1" });
    expect(consentRevokeMsg("m1")).toEqual({ type: "meeting_consent_revoke", meetingId: "m1" });
  });
});
