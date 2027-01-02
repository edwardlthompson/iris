/**
 * Owner-entered credentials for the Jira, Linear and Slack tracker sources (FU-03). The phone sends the fields, and the
 * host checks them before it writes connectors.json. The status never echoes a secret. It says whether a source is set,
 * and shows only the site or the channel. A blank secret field keeps the saved value.
 */
import type { ConnectorSettings } from "./config.js";

export const TRACKER_CREDENTIAL_SOURCES = ["jira", "linear", "slack"] as const;
export type TrackerCredentialSource = (typeof TRACKER_CREDENTIAL_SOURCES)[number];

export function isTrackerCredentialSource(value: unknown): value is TrackerCredentialSource {
  return (
    typeof value === "string" && (TRACKER_CREDENTIAL_SOURCES as readonly string[]).includes(value)
  );
}

export type TrackerCredentialStatus = {
  jira: { configured: boolean; baseUrl: string };
  linear: { configured: boolean };
  slack: { configured: boolean; channel: string };
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** What the phone may show: whether each source is set, and its site or channel. Never a token. */
export function trackerCredentialStatus(settings: ConnectorSettings): TrackerCredentialStatus {
  const jira = settings.jira ?? {};
  const linear = settings.linear ?? {};
  const slack = settings.slack ?? {};
  return {
    jira: {
      configured: Boolean(text(jira.baseUrl) && text(jira.email) && text(jira.apiToken)),
      baseUrl: text(jira.baseUrl),
    },
    linear: { configured: Boolean(text(linear.apiKey)) },
    slack: {
      configured: Boolean(text(slack.botToken) && text(slack.channel)),
      channel: text(slack.channel),
    },
  };
}

export type TrackerCredentialInput = {
  source: string;
  clear?: boolean | undefined;
  fields?: Record<string, unknown> | undefined;
};

/** Checks the fields and returns the settings to write. Nothing is written here. */
export function applyTrackerCredentials(
  settings: ConnectorSettings,
  input: TrackerCredentialInput,
): { ok: true; next: ConnectorSettings } | { ok: false; error: string } {
  if (!isTrackerCredentialSource(input.source))
    return { ok: false, error: "Unknown tracker source." };
  const source = input.source;
  const next: ConnectorSettings = { ...settings };
  if (input.clear === true) {
    delete next[source];
    return { ok: true, next };
  }
  const fields = input.fields ?? {};
  const prev = settings[source] ?? {};
  const field = (key: string, max: number): string => {
    const value = fields[key];
    return typeof value === "string" ? value.trim().slice(0, max) : "";
  };
  const saved = (key: string): string => text(prev[key]);
  if (source === "jira") {
    const baseUrl = field("baseUrl", 300) || saved("baseUrl");
    const email = field("email", 200) || saved("email");
    const apiToken = field("apiToken", 500) || saved("apiToken");
    const jql = field("jql", 500);
    if (!/^https:\/\/[^\s/]+/i.test(baseUrl))
      return { ok: false, error: "Jira needs an https site address." };
    if (!email.includes("@")) return { ok: false, error: "Jira needs the account email." };
    if (!apiToken) return { ok: false, error: "Jira needs an API token." };
    next.jira = { baseUrl, email, apiToken, ...(jql ? { jql } : {}) };
    return { ok: true, next };
  }
  if (source === "linear") {
    const apiKey = field("apiKey", 300) || saved("apiKey");
    if (!apiKey) return { ok: false, error: "Linear needs an API key." };
    next.linear = { apiKey };
    return { ok: true, next };
  }
  const botToken = field("botToken", 300) || saved("botToken");
  const channel = field("channel", 40) || saved("channel");
  if (!/^xox[bp]-[\w-]{10,}$/.test(botToken)) {
    return { ok: false, error: "Slack needs a token that starts with xoxb- or xoxp-." };
  }
  if (!/^[CGD][A-Z0-9]{6,}$/.test(channel)) {
    return { ok: false, error: "Slack needs a channel ID that starts with C, G or D." };
  }
  next.slack = { botToken, channel };
  return { ok: true, next };
}
