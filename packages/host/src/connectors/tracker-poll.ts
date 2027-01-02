/**
 * Delta pollers for the tracker sources (GAP-05). A poller returns only what is new since its last call. The first call
 * sets the baseline and returns nothing, so subscribing does not flood the queue with old items. A failed fetch throws
 * and keeps the old state, so the next call reports what it missed. Item text is untrusted, like email text.
 */
import { jiraSearchIssues } from "./enterprise-tasks.js";
import { linearListIssues, type LinearIssue } from "./linear.js";
import { slackListMessages } from "./slack.js";

export type TrackerPoll = () => Promise<string[]>;

/** Keys remembered per poller. The oldest are forgotten first, so a long-running poller stays bounded. */
const SEEN_CAP = 500;
/** Items reported per poll, so one pass cannot flood a routine. */
const PER_POLL_CAP = 20;

export const DEFAULT_JIRA_JQL =
  "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC";

export function createDeltaPoller<T>(
  fetchItems: () => Promise<T[]>,
  keyOf: (item: T) => string,
  describe: (item: T) => string,
): TrackerPoll {
  const state: { seen: Set<string> | null } = { seen: null };
  return async () => {
    const items = await fetchItems();
    const keyed = items.map((item) => ({ item, key: keyOf(item) }));
    if (state.seen === null) {
      state.seen = new Set(keyed.map((k) => k.key));
      return [];
    }
    const seen = state.seen;
    const fresh = keyed.filter((k) => !seen.has(k.key));
    for (const k of keyed) seen.add(k.key);
    while (seen.size > SEEN_CAP) seen.delete(seen.values().next().value as string);
    return fresh.slice(0, PER_POLL_CAP).map((k) => describe(k.item));
  };
}

/** Jira issues assigned to the owner. A status change is a new item, so a move to Done is reported too. */
export function jiraAssignedPoller(
  opts: { baseUrl: string; email: string; apiToken: string; jql?: string | undefined },
  fetchFn?: typeof fetch,
): TrackerPoll {
  const base = opts.baseUrl.replace(/\/$/, "");
  return createDeltaPoller(
    () =>
      jiraSearchIssues(
        {
          baseUrl: base,
          email: opts.email,
          apiToken: opts.apiToken,
          jql: opts.jql?.trim() || DEFAULT_JIRA_JQL,
        },
        fetchFn,
      ),
    (i) => `${i.key}|${i.status}`,
    (i) => `Jira ${i.key} ${i.summary} (${i.status}) ${base}/browse/${i.key}`,
  );
}

/** The newest Linear issues. An issue whose state changes is a new item. */
export function linearRecentPoller(
  opts: { apiKey: string },
  fetchFn?: NonNullable<Parameters<typeof linearListIssues>[0]["fetch"]>,
): TrackerPoll {
  return createDeltaPoller(
    () => linearListIssues({ apiKey: opts.apiKey, limit: 20, fetch: fetchFn }),
    (i: LinearIssue) => `${i.id}|${i.state}`,
    (i: LinearIssue) => `Linear ${i.identifier} ${i.title} (${i.state}) ${i.url}`,
  );
}

/** New messages in one Slack channel. Each message is reported once, by its timestamp; an edit is not a new item. */
export function slackChannelPoller(
  opts: { token: string; channel: string },
  fetchFn?: typeof fetch,
): TrackerPoll {
  return createDeltaPoller(
    () => slackListMessages({ token: opts.token, channel: opts.channel }, fetchFn),
    (m) => m.ts,
    (m) => `Slack ${opts.channel} from ${m.user}: ${m.text}`,
  );
}
