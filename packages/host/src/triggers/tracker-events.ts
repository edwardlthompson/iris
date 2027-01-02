/**
 * Production side of the tracker pollers (GAP-05). For each tracker source that an enabled tracker routine uses, it reads
 * the owner's connector settings, polls at most once a minute, and queues the new items as "tracker" events tagged with
 * their source. A source with no credentials is skipped. Slack has no poller yet, so it queues nothing.
 */
import { readConnectorSettings, type ConnectorSettings } from "../connectors/config.js";
import { linearApiKey } from "../connectors/tools.js";
import {
  jiraAssignedPoller,
  linearRecentPoller,
  slackChannelPoller,
  type TrackerPoll,
} from "../connectors/tracker-poll.js";
import type { TrackerSource } from "./routines.js";
import { pushRoutineEvent } from "./webhook-server.js";

export const TRACKER_POLL_MS = 60_000;

export type TrackerPollDeps = {
  settings: () => ConnectorSettings;
  now: () => number;
  /** A poller for the source, or null when its credentials are missing. `signature` changes when the credentials do. */
  build: (
    source: TrackerSource,
    settings: ConnectorSettings,
  ) => { signature: string; poll: TrackerPoll } | null;
  push: (detail: string, source: TrackerSource) => void;
};

/**
 * Builds the runner's tracker poll. A poller keeps its baseline while its credentials stay the same, so a restart of the
 * poll after new credentials starts from a fresh baseline, and never floods the queue with old items.
 */
export function createTrackerPoller(
  deps: TrackerPollDeps,
): (sources: TrackerSource[]) => Promise<void> {
  const pollers = new Map<TrackerSource, { signature: string; poll: TrackerPoll }>();
  const lastPolled = new Map<TrackerSource, number>();
  return async (sources) => {
    const settings = deps.settings();
    const now = deps.now();
    for (const source of sources) {
      const built = deps.build(source, settings);
      if (!built) continue;
      const last = lastPolled.get(source);
      if (last !== undefined && now - last < TRACKER_POLL_MS) continue;
      let current = pollers.get(source);
      if (!current || current.signature !== built.signature) {
        current = { signature: built.signature, poll: built.poll };
        pollers.set(source, current);
      }
      lastPolled.set(source, now);
      try {
        for (const detail of await current.poll()) deps.push(detail, source);
      } catch {
        /* a failed poll keeps its state, so the next one reports what it missed */
      }
    }
  };
}

/** The poller for one source from connectors.json, or null. Jira needs an https site, an email and a token. */
export function buildTrackerPoller(
  source: TrackerSource,
  settings: ConnectorSettings,
): { signature: string; poll: TrackerPoll } | null {
  if (source === "jira") {
    const jira: Record<string, unknown> = settings.jira ?? {};
    const baseUrl = typeof jira.baseUrl === "string" ? jira.baseUrl.trim() : "";
    const email = typeof jira.email === "string" ? jira.email.trim() : "";
    const apiToken = typeof jira.apiToken === "string" ? jira.apiToken.trim() : "";
    const jql = typeof jira.jql === "string" ? jira.jql : undefined;
    if (!baseUrl || !email || !apiToken || !/^https:\/\//i.test(baseUrl)) return null;
    return {
      signature: JSON.stringify(["jira", baseUrl, email, apiToken, jql ?? ""]),
      poll: jiraAssignedPoller({ baseUrl, email, apiToken, jql }),
    };
  }
  if (source === "linear") {
    const apiKey = linearApiKey(settings);
    if (!apiKey) return null;
    return { signature: JSON.stringify(["linear", apiKey]), poll: linearRecentPoller({ apiKey }) };
  }
  if (source === "slack") {
    // A Slack channel needs its bot token and a channel ID (C, G or D, then letters and digits), not a name.
    const slack: Record<string, unknown> = settings.slack ?? {};
    const token = typeof slack.botToken === "string" ? slack.botToken.trim() : "";
    const channel = typeof slack.channel === "string" ? slack.channel.trim() : "";
    if (!token || !/^[CGD][A-Z0-9]{6,}$/.test(channel)) return null;
    return {
      signature: JSON.stringify(["slack", token, channel]),
      poll: slackChannelPoller({ token, channel }),
    };
  }
  return null;
}

/** The runner's tracker poll, wired to the real settings file, clock and event queue. */
export function productionTrackerPoll(): (sources: TrackerSource[]) => Promise<void> {
  return createTrackerPoller({
    settings: () => readConnectorSettings(),
    now: () => Date.now(),
    build: buildTrackerPoller,
    push: (detail, source) => pushRoutineEvent("tracker", detail, { tag: source }),
  });
}
