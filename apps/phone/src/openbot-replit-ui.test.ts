import { describe, expect, it } from "vitest";
import { digestPanelHtml } from "../www/digest-panel.js";
import { replitHandoffHtml, validateReplitUrlClient } from "../www/replit-handoff.js";
import { legsListHtml } from "../www/legs-list-model.js";

describe("OpenBot & Replit UI controls", () => {
  it("renders Chief of Staff Digest empty, loading, and populated states with escaped HTML", () => {
    expect(digestPanelHtml({ loading: true })).toContain("Loading digest");
    expect(digestPanelHtml({ items: [] })).toContain("No bot findings recorded yet");
    const html = digestPanelHtml({
      digest: "Chief of Staff digest (2):\n- <script>x</script>",
      items: [
        {
          botName: "News Bot",
          origin: "schedule",
          severity: "attention",
          summary: "Step 2 unclosed <b>now</b>",
          ts: 1_700_000_000_000,
        },
        {
          botName: "Argus",
          origin: "routine",
          severity: "error",
          summary: "Timed out",
          ts: 1_700_000_100_000,
        },
      ],
    });
    expect(html).toContain("ATTN");
    expect(html).toContain("ERROR");
    expect(html).toContain('data-bt="refreshDigest"');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>now</b>");
  });

  it("validates Replit workspace URLs and renders honest UI-handoff controls", () => {
    expect(validateReplitUrlClient("")).toBe("");
    expect(validateReplitUrlClient("https://replit.com/@ed/app")).toBe(
      "https://replit.com/@ed/app",
    );
    expect(validateReplitUrlClient("https://app.replit.app/")).toBe("https://app.replit.app/");
    expect(validateReplitUrlClient("https://replit.com.evil.com/")).toBeNull();
    expect(validateReplitUrlClient("http://replit.com/@ed/app")).toBeNull();

    const html = replitHandoffHtml(
      {
        state: { mode: "power", workspaceUrl: "https://replit.com/@ed/demo" },
        launchUrl: "https://replit.com/@ed/demo",
        cooldownActive: true,
        cooldownRemainingMs: 120_000,
      },
      "Sample error",
    );
    expect(html).toContain("UI handoff only");
    expect(html).toContain("Cooldown active (2m left)");
    expect(html).toContain('value="power" selected');
    expect(html).toContain('href="https://replit.com/@ed/demo"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Sample error");
  });

  it("embeds the Replit handoff panel under the replit row in legsListHtml", () => {
    const out = legsListHtml({
      legs: [
        {
          id: "replit",
          label: "Replit (Free Mode · UI handoff)",
          setup: "UI-only",
          connected: false,
          enabled: false,
          available: false,
        },
      ],
      replitState: { state: { mode: "free" }, launchUrl: "https://replit.com" },
    });
    expect(out).toContain("data-replit-panel");
    expect(out).toContain("data-replit-save");
    expect(out).toContain("data-replit-open");
  });
});
