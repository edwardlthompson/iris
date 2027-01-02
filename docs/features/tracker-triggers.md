# Feature: Jira, Linear and Slack tracker triggers (GAP-05)

> Gap list row GAP-05 (top 5). Tracker items get their own queue kind, so Slack and Linear items stop landing in the shared "webhook" kind. Jira is new.

## Acceptance criteria

- ✅ Slack and Linear items are queued as `tracker` events tagged with their source (`tracker-events.test.ts`, `wave6.test.ts`)
- ✅ A tracker routine takes only its source's items, with an optional text filter (`tracker-events.test.ts`)
- ✅ Jira issues assigned to the owner are polled with basic auth and a JQL; a status change counts as a new item (`tracker-poll.test.ts`)
- ✅ The first poll sets the baseline, so subscribing does not flood the queue (`tracker-poll.test.ts`)
- ✅ A source is polled at most once a minute, and only while an enabled tracker routine uses it (`tracker-events.test.ts`)
- ✅ Slack has a poller: it reads the newest 20 messages of one channel (an ID starting C, G or D) with the bot token in the Authorization header only, and a new message counts once (`connectors/slack.ts`, `connectors/slack.test.ts`, `triggers/tracker-slack.test.ts`; decision CR-1)
- ✅ Jira, Linear and Slack credentials can be saved from the phone's Connectors sheet. The status shows set or not set, never a token; a blank secret keeps the saved one; the file is encrypted at rest (`connectors/tracker-credentials.ts`, `connectors/tracker-credentials.test.ts`, `tracker-credentials-controls.test.ts`, `apps/phone/www/tracker-credentials-form.js`, `apps/phone/src/tracker-credentials-form.test.ts`; decision CR-1)

## Smoke scenario

1. _Given_ `connectors.json` has a `jira` block with an https site, an email and a token
2. _And_ a tracker routine watches source `jira`
3. _When_ an issue is assigned to the owner
4. _Then_ within about a minute the run log shows "New jira item: Jira KEY …"

## Container map

| Layer | Path |
|-------|------|
| Delta pollers and the Jira and Linear fetches | `packages/host/src/connectors/tracker-poll.ts` |
| Production poll: settings, rate limit, queue | `packages/host/src/triggers/tracker-events.ts` |
| Tracker trigger, its check and its take | `packages/host/src/triggers/routines.ts` |
| Queue kind `tracker` | `packages/host/src/triggers/webhook-server.ts` |
| Slack and Linear tagging | `packages/host/src/connectors/smtp-and-pollers.ts` |
| Runner hook | `packages/host/src/triggers/routine-runner.ts` |

## Tests

- Automated: yes — `packages/host/src/connectors/tracker-poll.test.ts`, `packages/host/src/triggers/tracker-events.test.ts`, `packages/host/src/wave6.test.ts`, `packages/host/src/connectors/slack.test.ts`, `packages/host/src/triggers/tracker-slack.test.ts`, `packages/host/src/connectors/tracker-credentials.test.ts`, `packages/host/src/tracker-credentials-controls.test.ts`, `apps/phone/src/tracker-credentials-form.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| Tracker text is untrusted, like email | It reaches the bot as context only. Any action it leads to still goes through the bot's approval ladder |
| Polling could exhaust a tracker's rate limit | One poll per source per minute, and at most 20 items per poll |
| A changed token could replay old items | A new credential signature starts a new baseline |
