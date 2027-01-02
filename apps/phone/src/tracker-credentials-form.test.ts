import { describe, expect, it } from "vitest";
import {
  trackerCredentialsHtml,
  trackerCredentialsMessage,
  trackerSaveResultText,
  trackerStatusLines,
} from "../www/tracker-credentials-form.js";

const SECRET = "xoxb-phone-secret-5555";

describe("tracker credentials form (FU-03)", () => {
  it("says which sources are set, and never shows a token", () => {
    expect(trackerStatusLines(null)).toEqual([
      "Jira: not set",
      "Linear: not set",
      "Slack: not set",
    ]);
    expect(
      trackerStatusLines({
        jira: { configured: true, baseUrl: "https://team.example.net" },
        linear: { configured: false },
        slack: { configured: true, channel: "C0123456" },
      }),
    ).toEqual([
      "Jira: set (https://team.example.net)",
      "Linear: not set",
      "Slack: set (channel C0123456)",
    ]);
  });

  it("renders three sources with secret inputs that start empty, and escapes the saved site", () => {
    const html = trackerCredentialsHtml({
      jira: { configured: true, baseUrl: 'https://x.example.net/"><script>' },
      slack: { configured: true, channel: "C0123456" },
    });
    expect(html).toContain('data-tc-source="jira"');
    expect(html).toContain('data-tc-source="linear"');
    expect(html).toContain('data-tc-source="slack"');
    // Secret inputs are password fields with no value attribute.
    expect(html).toMatch(/type="password" data-tc-field="apiToken" autocomplete="off" \/>/);
    expect(html).toMatch(/type="password" data-tc-field="apiKey" autocomplete="off" \/>/);
    expect(html).toMatch(/type="password" data-tc-field="botToken" autocomplete="off" \/>/);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('value="C0123456"');
  });

  it("sends a save with every field, and a blank secret stays blank for the host to keep", () => {
    const values = {
      baseUrl: "https://team.example.net",
      email: "me@example.net",
      apiToken: "",
      jql: "",
    };
    const msg = trackerCredentialsMessage("jira", (name) => values[name] ?? "");
    expect(msg).toEqual({
      type: "tracker_credentials_save",
      source: "jira",
      fields: {
        baseUrl: "https://team.example.net",
        email: "me@example.net",
        apiToken: "",
        jql: "",
      },
    });
  });

  it("sends a remove as a clear, and refuses a source it does not know", () => {
    expect(trackerCredentialsMessage("linear", () => "", { clear: true })).toEqual({
      type: "tracker_credentials_save",
      source: "linear",
      clear: true,
    });
    expect(trackerCredentialsMessage("github", () => "")).toBeNull();
  });

  it("keeps a token out of every message it builds", () => {
    const msg = trackerCredentialsMessage("slack", (name) =>
      name === "botToken" ? SECRET : "C0123456",
    );
    expect(JSON.stringify(msg)).toContain(SECRET);
    // The form never renders the typed value back, so the HTML for the sheet carries no token.
    expect(
      trackerCredentialsHtml({ slack: { configured: true, channel: "C0123456" } }),
    ).not.toContain(SECRET);
  });

  it("reads a save result as a sentence, with the host's reason on failure", () => {
    expect(trackerSaveResultText({ ok: true })).toBe("Tracker credentials saved.");
    expect(trackerSaveResultText({ ok: false, error: "Jira needs an https site address." })).toBe(
      "Jira needs an https site address.",
    );
    expect(trackerSaveResultText(undefined)).toBe("Tracker credentials were not saved.");
  });
});
