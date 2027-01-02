import { describe, expect, it } from "vitest";
import { applyTrackerCredentials, trackerCredentialStatus } from "./tracker-credentials.js";
import type { ConnectorSettings } from "./config.js";

const JIRA_TOKEN = "jira-secret-token-0001";
const LINEAR_KEY = "lin_api_secret_0002";
const SLACK_TOKEN = "xoxb-slack-secret-0003";

const saved: ConnectorSettings = {
  jira: { baseUrl: "https://team.example.net", email: "owner@example.net", apiToken: JIRA_TOKEN },
  linear: { apiKey: LINEAR_KEY },
  slack: { botToken: SLACK_TOKEN, channel: "C0123456" },
};

describe("tracker credentials (FU-03)", () => {
  it("shows set or not, and the site or channel, never a token", () => {
    const status = trackerCredentialStatus(saved);
    expect(status).toEqual({
      jira: { configured: true, baseUrl: "https://team.example.net" },
      linear: { configured: true },
      slack: { configured: true, channel: "C0123456" },
    });
    const text = JSON.stringify(status);
    expect(text).not.toContain(JIRA_TOKEN);
    expect(text).not.toContain(LINEAR_KEY);
    expect(text).not.toContain(SLACK_TOKEN);
    expect(trackerCredentialStatus({})).toEqual({
      jira: { configured: false, baseUrl: "" },
      linear: { configured: false },
      slack: { configured: false, channel: "" },
    });
  });

  it("accepts a valid Jira entry and does not change the settings it was given", () => {
    const before = JSON.stringify(saved);
    const res = applyTrackerCredentials(saved, {
      source: "jira",
      fields: {
        baseUrl: "https://new.example.net/",
        email: "me@example.net",
        apiToken: "new-token-abc",
        jql: "project = X",
      },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.next.jira).toEqual({
        baseUrl: "https://new.example.net/",
        email: "me@example.net",
        apiToken: "new-token-abc",
        jql: "project = X",
      });
      expect(res.next.linear).toEqual(saved.linear);
    }
    expect(JSON.stringify(saved)).toBe(before);
  });

  it("refuses a Jira site that is not https, a missing email, or a missing token", () => {
    const base = { baseUrl: "https://a.example.net", email: "me@example.net", apiToken: "tok" };
    expect(
      applyTrackerCredentials(
        {},
        { source: "jira", fields: { ...base, baseUrl: "http://a.example.net" } },
      ).ok,
    ).toBe(false);
    expect(applyTrackerCredentials({}, { source: "jira", fields: { ...base, email: "" } }).ok).toBe(
      false,
    );
    expect(
      applyTrackerCredentials({}, { source: "jira", fields: { ...base, apiToken: "" } }).ok,
    ).toBe(false);
  });

  it("keeps the saved Jira token when the token field is left blank", () => {
    const res = applyTrackerCredentials(saved, {
      source: "jira",
      fields: { baseUrl: "https://team.example.net", email: "owner@example.net", apiToken: "" },
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.next.jira?.apiToken).toBe(JIRA_TOKEN);
  });

  it("keeps the saved Linear key when the field is blank, and refuses an empty key with none saved", () => {
    const kept = applyTrackerCredentials(saved, { source: "linear", fields: { apiKey: "" } });
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(kept.next.linear?.apiKey).toBe(LINEAR_KEY);
    expect(applyTrackerCredentials({}, { source: "linear", fields: {} }).ok).toBe(false);
  });

  it("checks the Slack token prefix and the channel ID, and never echoes the token back", () => {
    const badToken = applyTrackerCredentials(
      {},
      {
        source: "slack",
        fields: { botToken: "not-a-slack-token-9999", channel: "C0123456" },
      },
    );
    expect(badToken.ok).toBe(false);
    if (!badToken.ok) expect(badToken.error).not.toContain("not-a-slack-token-9999");
    expect(
      applyTrackerCredentials(
        {},
        { source: "slack", fields: { botToken: SLACK_TOKEN, channel: "general" } },
      ).ok,
    ).toBe(false);
    const good = applyTrackerCredentials(
      {},
      { source: "slack", fields: { botToken: SLACK_TOKEN, channel: "G0123456" } },
    );
    expect(good.ok).toBe(true);
    if (good.ok) expect(good.next.slack).toEqual({ botToken: SLACK_TOKEN, channel: "G0123456" });
  });

  it("removes a source on clear, and refuses a source it does not know", () => {
    const cleared = applyTrackerCredentials(saved, { source: "linear", clear: true });
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(cleared.next.linear).toBeUndefined();
      expect(cleared.next.jira).toEqual(saved.jira);
    }
    expect(applyTrackerCredentials(saved, { source: "github", fields: {} })).toEqual({
      ok: false,
      error: "Unknown tracker source.",
    });
  });
});
